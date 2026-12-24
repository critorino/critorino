import { ed25519 } from "@noble/curves/ed25519.js";

import { base58Decode, base58Encode } from "@critorino/core/base58";

import type { SpendingKey } from "./keys.ts";
import { ASSOCIATED_TOKEN_PROGRAM, associatedTokenAddress, solanaRpc, TOKEN_PROGRAM } from "./solana.ts";
import type { Fetch, SweepEntry } from "./types.ts";

export const SYSTEM_PROGRAM = "11111111111111111111111111111111";

const CONFIRM_POLLS = 20;
const CONFIRM_INTERVAL_MS = 1_500;

export interface AccountMeta {
  key: string;
  signer: boolean;
  writable: boolean;
}

export interface Instruction {
  program: string;
  accounts: AccountMeta[];
  data: Uint8Array;
}

function bytesOf(key: string): Uint8Array {
  const bytes = base58Decode(key);
  if (!bytes || bytes.length !== 32) throw new Error(`${key} is not a Solana key.`);
  return bytes;
}

function shortVec(length: number): number[] {
  const out: number[] = [];
  let rest = length;
  for (;;) {
    const byte = rest & 0x7f;
    rest >>= 7;
    if (rest === 0) {
      out.push(byte);
      return out;
    }
    out.push(byte | 0x80);
  }
}

function u64(value: bigint): number[] {
  if (value < 0n || value >= 1n << 64n) throw new RangeError("The amount does not fit a Solana transfer.");
  const out: number[] = [];
  for (let shift = 0n; shift < 64n; shift += 8n) out.push(Number((value >> shift) & 0xffn));
  return out;
}

export function systemTransfer(from: string, to: string, lamports: bigint): Instruction {
  return {
    program: SYSTEM_PROGRAM,
    accounts: [{ key: from, signer: true, writable: true }, { key: to, signer: false, writable: true }],
    data: Uint8Array.from([2, 0, 0, 0, ...u64(lamports)]),
  };
}

export function createTokenAccountIdempotent(payer: string, owner: string, mint: string, tokenProgram = TOKEN_PROGRAM): Instruction {
  return {
    program: ASSOCIATED_TOKEN_PROGRAM,
    accounts: [
      { key: payer, signer: true, writable: true },
      { key: associatedTokenAddress(owner, mint, tokenProgram), signer: false, writable: true },
      { key: owner, signer: false, writable: false },
      { key: mint, signer: false, writable: false },
      { key: SYSTEM_PROGRAM, signer: false, writable: false },
      { key: tokenProgram, signer: false, writable: false },
    ],
    data: Uint8Array.from([1]),
  };
}

export function tokenTransferChecked(source: string, mint: string, destination: string, owner: string, amount: bigint, decimals: number, tokenProgram = TOKEN_PROGRAM): Instruction {
  return {
    program: tokenProgram,
    accounts: [
      { key: source, signer: false, writable: true },
      { key: mint, signer: false, writable: false },
      { key: destination, signer: false, writable: true },
      { key: owner, signer: true, writable: false },
    ],
    data: Uint8Array.from([12, ...u64(amount), decimals]),
  };
}

export interface CompiledMessage {
  bytes: Uint8Array;
  signers: string[];
}

export function compileMessage(feePayer: string, instructions: readonly Instruction[], blockhash: string): CompiledMessage {
  const metas = new Map<string, { signer: boolean; writable: boolean }>([[feePayer, { signer: true, writable: true }]]);
  const merge = (key: string, signer: boolean, writable: boolean): void => {
    const known = metas.get(key);
    metas.set(key, { signer: signer || (known?.signer ?? false), writable: writable || (known?.writable ?? false) });
  };
  for (const instruction of instructions) {
    for (const account of instruction.accounts) merge(account.key, account.signer, account.writable);
    merge(instruction.program, false, false);
  }
  const rank = ({ signer, writable }: { signer: boolean; writable: boolean }): number => (signer ? 0 : 2) + (writable ? 0 : 1);
  const keys = [...metas.entries()]
    .filter(([key]) => key !== feePayer)
    .sort((a, b) => rank(a[1]) - rank(b[1]));
  const ordered: [string, { signer: boolean; writable: boolean }][] = [[feePayer, { signer: true, writable: true }], ...keys];
  const position = new Map(ordered.map(([key], index) => [key, index]));
  const signers = ordered.filter(([, meta]) => meta.signer).map(([key]) => key);
  const header = [
    signers.length,
    ordered.filter(([, meta]) => meta.signer && !meta.writable).length,
    ordered.filter(([, meta]) => !meta.signer && !meta.writable).length,
  ];
  const body: number[] = [...header, ...shortVec(ordered.length)];
  for (const [key] of ordered) body.push(...bytesOf(key));
  body.push(...bytesOf(blockhash), ...shortVec(instructions.length));
  for (const instruction of instructions) {
    body.push(position.get(instruction.program) ?? 0, ...shortVec(instruction.accounts.length));
    for (const account of instruction.accounts) body.push(position.get(account.key) ?? 0);
    body.push(...shortVec(instruction.data.length), ...instruction.data);
  }
  return { bytes: Uint8Array.from(body), signers };
}

export function signTransaction(message: CompiledMessage, keys: readonly SpendingKey[] | null): Uint8Array {
  const signatures = message.signers.map((signer) => {
    if (!keys) return new Uint8Array(64);
    const key = keys.find((candidate) => candidate.address === signer);
    if (!key) throw new Error(`No key was given for ${signer}.`);
    const secret = base58Decode(key.privateKey);
    if (!secret || secret.length !== 32) throw new Error("A Solana signing key is malformed.");
    if (base58Encode(ed25519.getPublicKey(secret)) !== signer) throw new Error("A Solana signing key does not match its address.");
    const signature = ed25519.sign(message.bytes, secret);
    secret.fill(0);
    return signature;
  });
  return Uint8Array.from([...shortVec(signatures.length), ...signatures.flatMap((signature) => [...signature]), ...message.bytes]);
}

async function signedMessage(message: CompiledMessage, keys: readonly SpendingKey[] | null): Promise<Uint8Array> {
  if (!keys?.some((key) => key.signer)) return signTransaction(message, keys);
  const signatures: number[] = [];
  for (const address of message.signers) {
    const signer = keys.find((key) => key.address === address)?.signer;
    if (!signer) throw new Error(`No approval was given for ${address}.`);
    signatures.push(...(await signer.solana(address, message.bytes)));
  }
  return Uint8Array.from([...shortVec(message.signers.length), ...signatures, ...message.bytes]);
}

function base64(bytes: Uint8Array): string {
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text);
}

interface TokenAccount {
  pubkey: string;
  account: { owner: string; data: { parsed: { info: { tokenAmount: { amount: string } } } } };
}

export interface SolanaSweepOptions {
  urls: readonly string[];
  keys: readonly SpendingKey[];
  destination: string;
  mint: string | null;
  decimals: number;
  asset: string;
  feeWallet?: SpendingKey | null;
  amounts?: ReadonlyMap<string, bigint>;
  /** Send the amount asked for or nothing, never what is left. */
  exact?: boolean;
  dryRun: boolean;
  fetcher?: Fetch;
  sleep?: (ms: number) => Promise<void>;
}

async function simulate(urls: readonly string[], transaction: Uint8Array, fetcher?: Fetch): Promise<string | null> {
  const result = await solanaRpc<{ value: { err: unknown; logs?: string[] | null } }>(
    urls, "simulateTransaction", [base64(transaction), { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }], fetcher,
  );
  if (result.value.err === null) return null;
  const log = (result.value.logs ?? []).reverse().find((line) => /insufficient|error|failed/i.test(line));
  return `The network would reject it: ${log ?? JSON.stringify(result.value.err)}`;
}

async function confirm(urls: readonly string[], signature: string, fetcher: Fetch | undefined, sleep: (ms: number) => Promise<void>): Promise<boolean> {
  for (let attempt = 0; attempt < CONFIRM_POLLS; attempt += 1) {
    const status = await solanaRpc<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>(
      urls, "getSignatureStatuses", [[signature]], fetcher,
    ).catch(() => null);
    const entry = status?.value[0];
    if (entry?.err) throw new Error(`The transfer failed on chain: ${JSON.stringify(entry.err)}`);
    if (entry && (entry.confirmationStatus === "confirmed" || entry.confirmationStatus === "finalized")) return true;
    await sleep(CONFIRM_INTERVAL_MS);
  }
  return false;
}

export async function sweepSolana(options: SolanaSweepOptions): Promise<SweepEntry[]> {
  const { urls, keys, destination, mint, decimals, asset, feeWallet = null, amounts, dryRun, fetcher } = options;
  const sleep = options.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  bytesOf(destination);
  const entries: SweepEntry[] = [];
  for (const key of keys) {
    const base = { index: key.index, address: key.address, asset };
    try {
      const { value: { blockhash } } = await solanaRpc<{ value: { blockhash: string } }>(urls, "getLatestBlockhash", [{ commitment: "confirmed" }], fetcher);
      const transfers: { instructions: Instruction[]; amount: bigint; payer: string; partial?: boolean }[] = [];
      if (!mint) {
        const { value: balance } = await solanaRpc<{ value: number }>(urls, "getBalance", [key.address, { commitment: "confirmed" }], fetcher);
        const draft = compileMessage(key.address, [systemTransfer(key.address, destination, BigInt(balance))], blockhash);
        const { value: fee } = await solanaRpc<{ value: number | null }>(urls, "getFeeForMessage", [base64(draft.bytes), { commitment: "confirmed" }], fetcher);
        if (fee === null) throw new Error("The network could not price the fee. Try again.");
        const spendable = BigInt(balance) - BigInt(fee);
        const requested = amounts?.get(key.address) ?? spendable;
        if (options.exact && requested > spendable) throw new Error("Not enough SOL for the amount and its fee.");
        const amount = requested < spendable ? requested : spendable;
        if (amount <= 0n) {
          entries.push({ ...base, status: "skipped", reason: "Not enough SOL to cover the fee." });
          continue;
        }
        transfers.push({ instructions: [systemTransfer(key.address, destination, amount)], amount, payer: key.address, partial: amount < requested });
      } else {
        const accounts = await solanaRpc<{ value: TokenAccount[] }>(urls, "getTokenAccountsByOwner", [key.address, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }], fetcher);
        let wanted = amounts?.get(key.address) ?? null;
        const payer = feeWallet?.address ?? key.address;
        // One payment is one transfer, so an exact amount has to come out of a single token account.
        const whole = options.exact && wanted !== null ? accounts.value.filter((account) => BigInt(account.account.data.parsed.info.tokenAmount.amount) >= wanted!).slice(0, 1) : accounts.value;
        for (const account of whole) {
          const held = BigInt(account.account.data.parsed.info.tokenAmount.amount);
          const amount = wanted === null ? held : (wanted < held ? wanted : held);
          if (amount <= 0n) continue;
          const program = account.account.owner;
          transfers.push({
            instructions: [
              createTokenAccountIdempotent(payer, destination, mint, program),
              tokenTransferChecked(account.pubkey, mint, associatedTokenAddress(destination, mint, program), key.address, amount, decimals, program),
            ],
            amount,
            payer,
          });
          if (wanted !== null) wanted -= amount;
        }
        if (options.exact && wanted !== null && wanted > 0n) throw new Error(accounts.value.length > 1 ? `The ${asset} is spread over several token accounts and none holds this amount. Move all of it to one address first.` : `Not enough ${asset}.`);
        if (!transfers.length) {
          entries.push({ ...base, status: "skipped", reason: `No ${asset} to move.` });
          continue;
        }
      }
      for (const transfer of transfers) {
        const message = compileMessage(transfer.payer, transfer.instructions, blockhash);
        const signed = await signedMessage(message, dryRun ? null : [key, ...(feeWallet ? [feeWallet] : [])]);
        const rejection = await simulate(urls, signed, fetcher);
        if (rejection) {
          entries.push({ ...base, status: "failed", amountAtomic: transfer.amount.toString(), reason: rejection });
          continue;
        }
        if (dryRun) {
          entries.push({ ...base, status: "simulated", amountAtomic: transfer.amount.toString(), ...(transfer.partial ? { partial: true, reason: "Less than asked: the rest pays the fee." } : {}) });
          continue;
        }
        // The first signature is the transaction's id, so it is known even when no answer comes back.
        const id = base58Encode(signed.slice(1, 65));
        let signature: string;
        try {
          signature = await solanaRpc<string>(urls, "sendTransaction", [base64(signed), { encoding: "base64", preflightCommitment: "confirmed" }], fetcher);
        } catch (error) {
          entries.push({ ...base, status: "failed", amountAtomic: transfer.amount.toString(), reason: (error as Error).message, txHash: id, unsure: true });
          continue;
        }
        const confirmed = await confirm(urls, signature, fetcher, sleep);
        entries.push({ ...base, status: "sent", amountAtomic: transfer.amount.toString(), txHash: signature, confirmed });
      }
    } catch (error) {
      entries.push({ ...base, status: "failed", reason: (error as Error).message });
    }
  }
  return entries;
}
