import { ed25519 } from "@noble/curves/ed25519.js";
import { hmac } from "@noble/hashes/hmac.js";
import { sha256, sha512 } from "@noble/hashes/sha2.js";
import { Mnemonic, getBytes } from "ethers";

import { base58Decode, base58Encode, isBase58Key } from "@critorino/core/base58";
import { mapWithLimit } from "@critorino/core/scan";

import { KeyError, type DerivedAddress, type SpendingKey } from "./keys.ts";
import { ChainReadError, type Fetch } from "./types.ts";

export const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
export const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
export const ASSOCIATED_TOKEN_PROGRAM = "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL";

export const SOLANA_DEFAULT_COUNT = 20;
export const SOLANA_MAX_COUNT = 1000;

const HARDENED = 0x80000000;
const TRANSACTION_VERSION = 1;
const TIMEOUT_MS = 10_000;
const encoder = new TextEncoder();

function steps(from: Uint8Array, path: readonly number[]): Uint8Array {
  let digest = from;
  for (const index of path) {
    const data = new Uint8Array(37);
    data.set(digest.subarray(0, 32), 1);
    new DataView(data.buffer).setUint32(33, (index | HARDENED) >>> 0);
    digest = hmac(sha512, digest.subarray(32), data);
  }
  return digest;
}

const rootOf = (seed: Uint8Array): Uint8Array => hmac(sha512, encoder.encode("ed25519 seed"), seed);

export const slip10 = (seed: Uint8Array, path: readonly number[]): Uint8Array => steps(rootOf(seed), path).slice(0, 32);

/** Everything a wallet needs for its Solana addresses, and nothing above them. */
export function solanaBranch(phrase: string): string {
  const seed = seedOf(phrase);
  const branch = base58Encode(steps(rootOf(seed), [44, 501]));
  seed.fill(0);
  return branch;
}

export function solanaKeyBelow(branch: string, index: number): SpendingKey {
  checkRange(index, 1);
  const from = base58Decode(branch);
  if (from?.length !== 64) throw new KeyError("The saved key could not be read. Delete it and save it again.");
  const secret = steps(from, [index, 0]).slice(0, 32);
  from.fill(0);
  const key = { index, address: base58Encode(ed25519.getPublicKey(secret)), privateKey: base58Encode(secret) };
  secret.fill(0);
  return key;
}

function seedOf(phrase: string): Uint8Array {
  const cleaned = phrase.trim().toLowerCase().split(/\s+/).join(" ");
  try {
    return getBytes(Mnemonic.fromPhrase(cleaned).computeSeed());
  } catch {
    throw new KeyError("That is not a valid recovery phrase.");
  }
}

function checkRange(start: number, count: number): void {
  if (!Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 0 || start + count > 2 ** 31) {
    throw new KeyError("Derivation range must be whole numbers.");
  }
}

export function isOnCurve(bytes: Uint8Array): boolean {
  try {
    ed25519.Point.fromBytes(bytes);
    return true;
  } catch {
    return false;
  }
}

const KNOWN_PROGRAMS: ReadonlySet<string> = new Set([
  TOKEN_PROGRAM,
  TOKEN_2022_PROGRAM,
  ASSOCIATED_TOKEN_PROGRAM,
  "MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr",
  "ComputeBudget111111111111111111111111111111",
  "Stake11111111111111111111111111111111111111",
  "Vote111111111111111111111111111111111111111",
  "BPFLoaderUpgradeab1e11111111111111111111111",
  "SysvarRent111111111111111111111111111111111",
  "SysvarC1ock11111111111111111111111111111111",
]);

export function isSolanaAddress(value: string): boolean {
  if (!isBase58Key(value) || KNOWN_PROGRAMS.has(value)) return false;
  try {
    return !ed25519.Point.fromBytes(base58Decode(value) ?? new Uint8Array()).isSmallOrder();
  } catch {
    return false;
  }
}

export function deriveSolanaAddresses(phrase: string, start = 0, count = 20): DerivedAddress[] {
  checkRange(start, count);
  const seed = seedOf(phrase);
  const addresses: DerivedAddress[] = [];
  for (let index = start; index < start + count; index += 1) {
    addresses.push({ index, address: base58Encode(ed25519.getPublicKey(slip10(seed, [44, 501, index, 0]))) });
  }
  seed.fill(0);
  return addresses;
}

export function solanaAddressList(text: string): string[] {
  const entries = text.split(/[\s,]+/).map((entry) => entry.trim()).filter(Boolean);
  if (entries.length > SOLANA_MAX_COUNT) throw new KeyError(`Paste at most ${SOLANA_MAX_COUNT} Solana addresses.`);
  entries.forEach((entry, position) => {
    if (!isSolanaAddress(entry)) throw new KeyError(`Solana address ${position + 1} is not a valid wallet address.`);
  });
  if (new Set(entries).size !== entries.length) throw new KeyError("The Solana list has the same address twice.");
  return entries;
}

export function solanaKeyAt(phrase: string, index: number): SpendingKey {
  return solanaKeyBelow(solanaBranch(phrase), index);
}

export function importedSolanaKey(value: string): SpendingKey {
  const bytes = base58Decode(value.trim());
  if (!bytes || (bytes.length !== 64 && bytes.length !== 32)) {
    throw new KeyError("A Solana private key is the base58 text your wallet exports (64 bytes).");
  }
  const secret = bytes.slice(0, 32);
  const address = base58Encode(ed25519.getPublicKey(secret));
  if (bytes.length === 64 && base58Encode(bytes.slice(32)) !== address) {
    throw new KeyError("That Solana private key is damaged: its two halves do not match.");
  }
  bytes.fill(0);
  return { index: null, address, privateKey: base58Encode(secret) };
}

export function programAddress(seeds: readonly Uint8Array[], programId: string): string {
  const program = base58Decode(programId);
  if (!program || program.length !== 32) throw new KeyError(`${programId} is not a program id.`);
  for (let bump = 255; bump >= 0; bump -= 1) {
    const hash = sha256(Uint8Array.from([...seeds.flatMap((seed) => [...seed]), bump, ...program, ...encoder.encode("ProgramDerivedAddress")]));
    if (!isOnCurve(hash)) return base58Encode(hash);
  }
  throw new KeyError("No program address exists for these seeds.");
}

export function associatedTokenAddress(owner: string, mint: string, tokenProgram = TOKEN_PROGRAM): string {
  const parts = [owner, tokenProgram, mint].map((value) => base58Decode(value));
  if (parts.some((part) => !part || part.length !== 32)) throw new KeyError("An owner, mint or program id is malformed.");
  return programAddress(parts as Uint8Array[], ASSOCIATED_TOKEN_PROGRAM);
}

export async function solanaRpc<T>(urls: readonly string[], method: string, params: unknown[], fetcher: Fetch = (input, init) => fetch(input, init)): Promise<T> {
  let last = "no Solana endpoint is configured";
  for (const url of urls) {
    try {
      const response = await fetcher(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) {
        last = `${new URL(url).host} returned ${response.status}`;
        continue;
      }
      const body = (await response.json()) as { result?: T; error?: { message?: string } };
      if (body.error) {
        last = body.error.message ?? "the endpoint refused the request";
        continue;
      }
      if (body.result === undefined) {
        last = "the endpoint returned no result";
        continue;
      }
      return body.result;
    } catch (error) {
      last = (error as Error).message;
    }
  }
  throw new ChainReadError(`Solana could not be read: ${last}`);
}

/** The free service answers up to this many accounts in one question. */
const ACCOUNTS_PER_QUESTION = 10;

export interface TokenAccount {
  pubkey: string;
  account: { owner: string; data: { parsed: { info: { mint?: string; tokenAmount: { amount: string } } } } };
}

type Account = { lamports: number; owner: string; data: TokenAccount["account"]["data"] | unknown } | null;

async function readAccounts(urls: readonly string[], addresses: readonly string[], fetcher?: Fetch): Promise<Account[]> {
  const parts = Array.from({ length: Math.ceil(addresses.length / ACCOUNTS_PER_QUESTION) }, (_, part) => addresses.slice(part * ACCOUNTS_PER_QUESTION, (part + 1) * ACCOUNTS_PER_QUESTION));
  const read = await mapWithLimit(parts, 3, (part) => solanaRpc<{ value: Account[] }>(urls, "getMultipleAccounts", [part, { encoding: "jsonParsed", commitment: "confirmed" }], fetcher));
  return read.flatMap(({ value }, part) => {
    if (value.length !== parts[part]!.length) throw new ChainReadError("Solana answered about other accounts.");
    return value;
  });
}

/**
 * The accounts where an owner holds a token. Free services no longer look them up by owner, so they are read at the address
 * where every wallet sends that token, under both token programs.
 */
export async function tokenAccountsOf(urls: readonly string[], owner: string, mint: string, fetcher?: Fetch): Promise<TokenAccount[]> {
  const places = [TOKEN_PROGRAM, TOKEN_2022_PROGRAM].map((program) => associatedTokenAddress(owner, mint, program));
  const read = await readAccounts(urls, places, fetcher);
  return places.flatMap((pubkey, position) => {
    const account = read[position] as TokenAccount["account"] | null | undefined;
    return account?.data?.parsed?.info?.tokenAmount ? [{ pubkey, account }] : [];
  });
}

export async function readSolanaBalances(urls: readonly string[], owners: readonly string[], mints: Readonly<Record<string, string>>, fetcher?: Fetch): Promise<Record<string, bigint>[]> {
  const wanted = Object.entries(mints);
  const read = await readAccounts(urls, owners.flatMap((owner) => [owner, ...wanted.map(([, mint]) => associatedTokenAddress(owner, mint))]), fetcher);
  return owners.map((_, position) => {
    const [own, ...tokens] = read.slice(position * (wanted.length + 1), (position + 1) * (wanted.length + 1));
    return { SOL: BigInt(own?.lamports ?? 0), ...Object.fromEntries(wanted.map(([asset], at) => [asset, BigInt((tokens[at] as TokenAccount["account"] | null)?.data?.parsed?.info?.tokenAmount?.amount ?? 0)])) };
  });
}

interface TokenBalance {
  accountIndex: number;
  mint: string;
  owner?: string;
  uiTokenAmount: { amount: string };
}

export interface SolanaTransaction {
  blockTime: number | null;
  meta: {
    err: unknown;
    fee?: number;
    preBalances: number[];
    postBalances: number[];
    preTokenBalances?: TokenBalance[];
    postTokenBalances?: TokenBalance[];
  } | null;
  transaction: { signatures: string[]; message: { accountKeys: ({ pubkey: string } | string)[] } };
}

export interface SignatureInfo {
  signature: string;
  err: unknown;
  blockTime: number | null;
  confirmationStatus?: string;
}

function accountKeys(tx: SolanaTransaction): string[] {
  return tx.transaction.message.accountKeys.map((key) => (typeof key === "string" ? key : key.pubkey));
}

export function receivedIn(tx: SolanaTransaction, recipient: string, mint: string | null): bigint {
  if (!tx.meta || tx.meta.err !== null) return 0n;
  if (!mint) {
    const index = accountKeys(tx).indexOf(recipient);
    if (index < 0) return 0n;
    const delta = BigInt(tx.meta.postBalances[index] ?? 0) - BigInt(tx.meta.preBalances[index] ?? 0);
    return index === 0 ? delta + BigInt(tx.meta.fee ?? 0) : delta;
  }
  const amount = (list: TokenBalance[] | undefined): bigint => (list ?? [])
    .filter((entry) => entry.mint === mint && entry.owner === recipient)
    .reduce((sum, entry) => sum + BigInt(entry.uiTokenAmount.amount), 0n);
  return amount(tx.meta.postTokenBalances) - amount(tx.meta.preTokenBalances);
}

export async function readTransaction(urls: readonly string[], signature: string, fetcher?: Fetch): Promise<SolanaTransaction | null> {
  const read = (version: number): Promise<SolanaTransaction | null> => solanaRpc<SolanaTransaction | null>(
    urls, "getTransaction", [signature, { encoding: "jsonParsed", commitment: "confirmed", maxSupportedTransactionVersion: version }], fetcher,
  );
  try {
    return await read(TRANSACTION_VERSION);
  } catch (error) {
    const newer = /maxSupportedTransactionVersion"?\s*:\s*(\d+)/.exec((error as Error).message)?.[1];
    if (newer === undefined || Number(newer) <= TRANSACTION_VERSION) throw error;
    return read(Number(newer));
  }
}

export async function signaturesFor(urls: readonly string[], address: string, limit: number, fetcher?: Fetch): Promise<SignatureInfo[]> {
  return solanaRpc<SignatureInfo[]>(urls, "getSignaturesForAddress", [address, { limit, commitment: "confirmed" }], fetcher);
}

export interface ReferenceWatch {
  urls: readonly string[];
  reference: string;
  recipient: string;
  mint: string | null;
  seen: Map<string, bigint>;
  fetcher?: Fetch;
}

export async function receivedWithReference({ urls, reference, recipient, mint, seen, fetcher }: ReferenceWatch): Promise<bigint> {
  const signatures = await signaturesFor(urls, reference, 20, fetcher);
  for (const entry of signatures) {
    if (entry.err !== null || seen.has(entry.signature)) continue;
    const tx = await readTransaction(urls, entry.signature, fetcher);
    if (!tx) throw new Error("A payment with this reference exists but cannot be read yet.");
    const amount = receivedIn(tx, recipient, mint);
    seen.set(entry.signature, amount > 0n ? amount : 0n);
  }
  return [...seen.values()].reduce((sum, amount) => sum + amount, 0n);
}

export async function linkReference(fragment: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(`critorino/solana-reference/v1|${fragment}`));
  return base58Encode(new Uint8Array(digest));
}
