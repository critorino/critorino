import { Interface, SigningKey, getBytes, hexlify, sha256 } from "ethers";

import { formatAtomic } from "@critorino/core/amounts";
import { mapWithLimit } from "@critorino/core/scan";

import { isTronAddress, tronToHex, type SpendingKey } from "./keys.ts";
import { ChainReadError, type Fetch, type SweepEntry } from "./types.ts";
import { decodeFields, fieldBytes, fieldNumber, type ProtoField } from "./protobuf.ts";

export const TRON_TRANSFER_BANDWIDTH = 350;
export const DEFAULT_FEE_LIMIT_SUN = 40_000_000n;
const TIMEOUT_MS = 10_000;
const TRANSFER_SELECTOR = "a9059cbb";
const CONTRACT_TYPES = { transfer: 1n, trigger: 31n } as const;

export class TronError extends Error {
  override name = "TronError";
}

export interface TronClient {
  post(path: string, body: unknown): Promise<Record<string, unknown>>;
}

export interface TronTransaction {
  txID: string;
  raw_data: unknown;
  raw_data_hex: string;
  signature?: string[];
}

export interface TronTransfer {
  from: string;
  to: string;
  amount: bigint;
  contract?: string | null;
  feeLimitSun?: bigint;
}

export function tronClient(apiBases: readonly string[], fetcher: Fetch = fetch): TronClient {
  const hosts = apiBases.map((host) => host.trim().replace(/\/+$/, "")).filter(Boolean);
  if (!hosts.length) throw new TronError("No TRON endpoint is configured.");
  return {
    async post(path, body) {
      let lastError = "unknown error";
      for (const host of hosts) {
        let response: Response;
        try {
          response = await fetcher(`${host}${path}`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body, (_, value: unknown) => (typeof value === "bigint" ? Number(value) : value)),
            signal: AbortSignal.timeout(TIMEOUT_MS),
          });
        } catch (error) {
          lastError = `${host} could not be reached: ${(error as Error).message}`;
          continue;
        }
        if (response.status >= 500 || response.status === 429) {
          lastError = `${host} responded ${response.status}`;
          continue;
        }
        if (!response.ok) throw new ChainReadError(`TRON ${path} responded ${response.status}`);
        const parsed: unknown = await response.json().catch(() => null);
        if (!parsed || typeof parsed !== "object") throw new ChainReadError(`TRON ${path} returned something that is not JSON`);
        return parsed as Record<string, unknown>;
      }
      throw new ChainReadError(`No TRON endpoint answered: ${lastError}`);
    },
  };
}

function paramAddress(address: string): string {
  return tronToHex(address).slice(2).padStart(64, "0");
}

function paramUint(value: bigint): string {
  return value.toString(16).padStart(64, "0");
}

function safeAmount(value: bigint): number {
  if (value < 0n || value > BigInt(Number.MAX_SAFE_INTEGER)) throw new TronError("Amount is outside the range TRON accepts.");
  return Number(value);
}

export function decodeTronMessage(message: unknown): string {
  if (typeof message !== "string") return "";
  const hex = message.trim();
  if (hex.length < 2 || hex.length % 2 !== 0 || !/^[0-9a-fA-F]+$/.test(hex)) return message;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(getBytes(`0x${hex}`));
    return /^[\x20-\x7e\s]+$/.test(text) ? text : message;
  } catch {
    return message;
  }
}

export async function tokenBalance(client: TronClient, contract: string, owner: string): Promise<bigint> {
  const result = await client.post("/wallet/triggerconstantcontract", {
    owner_address: tronToHex(owner),
    contract_address: tronToHex(contract),
    function_selector: "balanceOf(address)",
    parameter: paramAddress(owner),
  });
  const raw = (result["constant_result"] as unknown[] | undefined)?.[0];
  if (typeof raw !== "string" || !/^[0-9a-fA-F]*$/.test(raw)) throw new ChainReadError("TRON returned no token balance.");
  return raw ? BigInt(`0x${raw}`) : 0n;
}

/** A public contract that answers many reads in one call. Only on the main network. */
const TRON_MULTICALL = "TEazPvZwDjDtFeJupyo7QunvnrnUjPH8ED";
const ADDRESSES_PER_QUESTION = 40;
const MANY = new Interface([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[] returnData)",
  "function getEthBalance(address addr) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
]);
const asEvm = (address: string): string => `0x${tronToHex(address).slice(2)}`;

async function readTogether(client: TronClient, addresses: readonly string[], tokens: Readonly<Record<string, string>>): Promise<Record<string, bigint>[]> {
  const assets = Object.entries(tokens);
  const calls = addresses.flatMap((address) => [
    [asEvm(TRON_MULTICALL), true, MANY.encodeFunctionData("getEthBalance", [asEvm(address)])],
    ...assets.map(([, contract]) => [asEvm(contract), true, MANY.encodeFunctionData("balanceOf", [asEvm(address)])]),
  ]);
  const answer = await client.post("/wallet/triggerconstantcontract", {
    owner_address: tronToHex(addresses[0]!),
    contract_address: tronToHex(TRON_MULTICALL),
    function_selector: MANY.getFunction("aggregate3")!.format("sighash"),
    parameter: MANY.encodeFunctionData("aggregate3", [calls]).slice(10),
  });
  const raw = (answer["constant_result"] as unknown[] | undefined)?.[0];
  if (typeof raw !== "string" || !raw) throw new ChainReadError("TRON did not answer for these addresses together.");
  const read = [...(MANY.decodeFunctionResult("aggregate3", `0x${raw}`)[0] as Iterable<[boolean, string]>)];
  if (read.length !== calls.length || read.some(([fine, value]) => !fine || value.length < 66)) throw new ChainReadError("TRON left some of these addresses out.");
  const width = assets.length + 1;
  return addresses.map((_, position) => Object.fromEntries(["TRX", ...assets.map(([asset]) => asset)].map((asset, at) => [asset, BigInt(read[position * width + at]![1])])));
}

/** One by one only where there is no way to ask for many. */
export async function readTronBalances(client: TronClient, addresses: readonly string[], tokens: Readonly<Record<string, string>>): Promise<Record<string, bigint>[]> {
  const read: Record<string, bigint>[] = [];
  for (let from = 0; from < addresses.length; from += ADDRESSES_PER_QUESTION) {
    const part = addresses.slice(from, from + ADDRESSES_PER_QUESTION);
    read.push(...(await readTogether(client, part, tokens).catch(() => mapWithLimit(part, 2, async (address) => {
      const { activated, balanceSun } = await accountStatus(client, address);
      const held = await Promise.all(Object.entries(tokens).map(async ([asset, contract]): Promise<[string, bigint]> => [asset, activated ? await tokenBalance(client, contract, address) : 0n]));
      return { TRX: balanceSun, ...Object.fromEntries(held) };
    }))));
  }
  return read;
}

export async function accountStatus(client: TronClient, address: string): Promise<{ activated: boolean; balanceSun: bigint }> {
  const result = await client.post("/wallet/getaccount", { address: tronToHex(address) });
  const balance = result["balance"];
  return { activated: Boolean(result["address"]), balanceSun: typeof balance === "number" ? BigInt(balance) : 0n };
}

export async function freeBandwidth(client: TronClient, address: string): Promise<number> {
  try {
    const result = await client.post("/wallet/getaccountresource", { address: tronToHex(address) });
    const free = Number(result["freeNetLimit"] ?? 0) - Number(result["freeNetUsed"] ?? 0);
    return Number.isFinite(free) && free > 0 ? free : 0;
  } catch {
    return 0;
  }
}

interface TronPrices {
  energy: bigint;
  bandwidth: bigint;
  newAccount: bigint;
}

async function tronPrices(client: TronClient): Promise<TronPrices> {
  const answer = await client.post("/wallet/getchainparameters", {});
  const listed = new Map((Array.isArray(answer["chainParameter"]) ? answer["chainParameter"] as { key?: string; value?: number }[] : []).map(({ key, value }) => [key, value]));
  const price = (key: string): bigint => {
    const value = listed.get(key);
    if (!Number.isSafeInteger(value)) throw new ChainReadError("TRON did not say what its fees are.");
    return BigInt(value!);
  };
  return { energy: price("getEnergyFee"), bandwidth: price("getTransactionFee"), newAccount: price("getCreateNewAccountFeeInSystemContract") + price("getCreateAccountFee") };
}

/** What these transfers would burn from the address that sends them, in sun, after what it can use for free. */
export async function tronFee(client: TronClient, from: string, transfers: readonly Omit<TronTransfer, "from">[]): Promise<bigint> {
  const prices = await tronPrices(client);
  const resources = await client.post("/wallet/getaccountresource", { address: tronToHex(from) });
  const left = (limit: string, used: string): bigint => {
    const free = Number(resources[limit] ?? 0) - Number(resources[used] ?? 0);
    return Number.isSafeInteger(free) && free > 0 ? BigInt(free) : 0n;
  };
  let energy = 0n;
  let opened = 0n;
  for (const { to, amount, contract } of transfers) {
    if (!contract) {
      if (!(await accountStatus(client, to)).activated) opened += prices.newAccount;
      continue;
    }
    const tried = await client.post("/wallet/triggerconstantcontract", {
      owner_address: tronToHex(from),
      contract_address: tronToHex(contract),
      function_selector: "transfer(address,uint256)",
      parameter: `${paramAddress(to)}${paramUint(amount)}`,
    });
    const outcome = (tried["transaction"] as { ret?: { ret?: string }[] } | undefined)?.ret?.[0]?.ret;
    if (outcome === "FAILED") throw new TronError("The token would refuse this transfer.");
    const used = tried["energy_used"];
    if (typeof used !== "number" || !Number.isSafeInteger(used)) throw new ChainReadError("TRON did not say what the transfer costs.");
    energy += BigInt(used);
  }
  const over = (needed: bigint, free: bigint): bigint => (needed > free ? needed - free : 0n);
  const free = left("NetLimit", "NetUsed") + left("freeNetLimit", "freeNetUsed");
  return opened + over(energy, left("EnergyLimit", "EnergyUsed")) * prices.energy + over(BigInt(transfers.length * TRON_TRANSFER_BANDWIDTH), free) * prices.bandwidth;
}

function single(fields: ProtoField[], number: number): ProtoField | undefined {
  const matches = fields.filter((field) => field.number === number);
  if (matches.length > 1) throw new TronError(`The transaction repeats field ${number}.`);
  return matches[0];
}

function sameBytes(actual: Uint8Array | null, expectedHex: string): boolean {
  return actual !== null && hexlify(actual).slice(2).toLowerCase() === expectedHex.toLowerCase();
}

export function verifyTronTransaction(transaction: TronTransaction, expected: TronTransfer): void {
  if (!/^[0-9a-fA-F]+$/.test(transaction.raw_data_hex) || !/^[0-9a-fA-F]{64}$/.test(transaction.txID)) {
    throw new TronError("The node returned a malformed transaction.");
  }
  const raw = getBytes(`0x${transaction.raw_data_hex}`);
  if (sha256(raw).slice(2).toLowerCase() !== transaction.txID.toLowerCase()) {
    throw new TronError("The transaction id does not match its contents. Refusing to sign.");
  }
  const rawFields = decodeFields(raw);
  const contracts = rawFields.filter((field) => field.number === 11);
  if (contracts.length !== 1) throw new TronError("The transaction must carry exactly one contract. Refusing to sign.");
  const contract = decodeFields(fieldBytes(contracts[0]));
  const type = fieldNumber(single(contract, 1));
  const any = decodeFields(fieldBytes(single(contract, 2)));
  const typeUrl = new TextDecoder().decode(fieldBytes(single(any, 1)));
  const body = decodeFields(fieldBytes(single(any, 2)));
  const owner = fieldBytes(single(body, 1));

  if (!sameBytes(owner, tronToHex(expected.from))) throw new TronError("The transaction spends from a different address. Refusing to sign.");

  if (expected.contract) {
    if (type !== CONTRACT_TYPES.trigger || typeUrl !== "type.googleapis.com/protocol.TriggerSmartContract") {
      throw new TronError("The node built a different kind of transaction. Refusing to sign.");
    }
    if (!sameBytes(fieldBytes(single(body, 2)), tronToHex(expected.contract))) throw new TronError("The transaction calls a different token contract. Refusing to sign.");
    for (const forbidden of [3, 5, 6]) {
      const value = single(body, forbidden);
      if (value && fieldNumber(value) !== 0n) throw new TronError("The transaction would also send TRX. Refusing to sign.");
    }
    const data = `${TRANSFER_SELECTOR}${paramAddress(expected.to)}${paramUint(expected.amount)}`;
    if (!sameBytes(fieldBytes(single(body, 4)), data)) throw new TronError("The transfer's recipient or amount differs from what was requested. Refusing to sign.");
    const feeLimit = single(rawFields, 18);
    const ceiling = expected.feeLimitSun ?? DEFAULT_FEE_LIMIT_SUN;
    if (!feeLimit || fieldNumber(feeLimit) > ceiling) throw new TronError("The transaction's fee limit is higher than requested. Refusing to sign.");
    return;
  }

  if (type !== CONTRACT_TYPES.transfer || typeUrl !== "type.googleapis.com/protocol.TransferContract") {
    throw new TronError("The node built a different kind of transaction. Refusing to sign.");
  }
  if (!sameBytes(fieldBytes(single(body, 2)), tronToHex(expected.to))) throw new TronError("The transaction pays a different recipient. Refusing to sign.");
  if (fieldNumber(single(body, 3)) !== expected.amount) throw new TronError("The transaction amount differs from what was requested. Refusing to sign.");
}

export async function buildTransfer(client: TronClient, transfer: TronTransfer): Promise<TronTransaction> {
  if (!isTronAddress(transfer.to)) throw new TronError("The destination is not a valid TRON address.");
  if (transfer.amount <= 0n) throw new TronError("The amount must be greater than zero.");
  let built: Record<string, unknown>;
  if (transfer.contract) {
    const response = await client.post("/wallet/triggersmartcontract", {
      owner_address: tronToHex(transfer.from),
      contract_address: tronToHex(transfer.contract),
      function_selector: "transfer(address,uint256)",
      parameter: `${paramAddress(transfer.to)}${paramUint(transfer.amount)}`,
      fee_limit: safeAmount(transfer.feeLimitSun ?? DEFAULT_FEE_LIMIT_SUN),
      call_value: 0,
    });
    const transaction = response["transaction"];
    if (!transaction || typeof transaction !== "object") {
      const result = response["result"] as { message?: unknown } | undefined;
      throw new TronError(decodeTronMessage(result?.message) || "TRON could not build the transfer.");
    }
    built = transaction as Record<string, unknown>;
  } else {
    built = await client.post("/wallet/createtransaction", {
      owner_address: tronToHex(transfer.from),
      to_address: tronToHex(transfer.to),
      amount: safeAmount(transfer.amount),
    });
    if (typeof built["txID"] !== "string") throw new TronError(decodeTronMessage(built["Error"]) || "TRON could not build the transfer.");
  }
  const transaction = built as unknown as TronTransaction;
  verifyTronTransaction(transaction, transfer);
  return transaction;
}

export function signTronTransaction(transaction: TronTransaction, privateKey: string): TronTransaction {
  const signature = new SigningKey(privateKey).sign(`0x${transaction.txID}`);
  const packed = `${signature.r.slice(2)}${signature.s.slice(2)}${signature.yParity.toString(16).padStart(2, "0")}`;
  return { ...transaction, signature: [packed] };
}

async function signedTron(key: SpendingKey, transaction: TronTransaction): Promise<TronTransaction> {
  return key.signer ? { ...transaction, signature: [await key.signer.tron(key.address, transaction.raw_data_hex)] } : signTronTransaction(transaction, key.privateKey);
}

/** The transaction was handed over and no answer came back. */
export class BroadcastLost extends Error {
  override name = "BroadcastLost";
  readonly txHash: string;
  constructor(txHash: string, message: string) {
    super(message);
    this.txHash = txHash;
  }
}

export async function sendTron(client: TronClient, key: SpendingKey, transfer: Omit<TronTransfer, "from">): Promise<string> {
  const transaction = await buildTransfer(client, { ...transfer, from: key.address });
  const signed = await signedTron(key, transaction);
  let broadcast: Record<string, unknown>;
  try {
    broadcast = await client.post("/wallet/broadcasttransaction", signed);
  } catch (error) {
    throw new BroadcastLost(transaction.txID, (error as Error).message);
  }
  // A second endpoint that already knows it means the first one took it and only its answer was lost.
  if (broadcast["result"] !== true && broadcast["code"] !== "DUP_TRANSACTION_ERROR") {
    throw new TronError(`TRON rejected the broadcast: ${decodeTronMessage(broadcast["message"]) || String(broadcast["code"] ?? "unknown error")}`);
  }
  return transaction.txID;
}

/** True once it is in a block and worked, false if it is there and failed, null if it did not appear in time. */
export async function waitForTronTx(client: TronClient, txID: string, { timeoutMs = 90_000, pollMs = 3_000 } = {}): Promise<boolean | null> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const info = await client.post("/wallet/gettransactioninfobyid", { value: txID });
      if (typeof info["blockNumber"] === "number") {
        const receipt = info["receipt"] as { result?: string } | undefined;
        return !receipt?.result || receipt.result === "SUCCESS";
      }
    } catch {
      // Polled again below.
    }
    await new Promise((resolve) => setTimeout(resolve, pollMs));
  }
  return null;
}

const FAILED_ON_CHAIN = "The network ran it and it failed. Only the fee was spent.";

async function tronOutcome(client: TronClient, entry: SweepEntry, wait: { timeoutMs?: number; pollMs?: number } = {}): Promise<SweepEntry> {
  if (entry.status !== "sent" || !entry.txHash) return entry;
  const worked = await waitForTronTx(client, entry.txHash, wait);
  return worked === false ? { ...entry, status: "failed", confirmed: true, reason: FAILED_ON_CHAIN } : { ...entry, confirmed: worked === true };
}

export interface TronSweepOptions {
  client: TronClient;
  keys: readonly SpendingKey[];
  destination: string;
  contract?: string | null;
  amounts?: ReadonlyMap<string, bigint>;
  reserveSun?: bigint;
  feeLimitSun?: bigint;
  /** Send the amount asked for or nothing, never what is left. */
  exact?: boolean;
  dryRun?: boolean;
  /** How long to wait for each transfer to be in a block. */
  wait?: { timeoutMs?: number; pollMs?: number };
  onProgress?: (entry: { address: string; index: number | null }) => void;
}

export async function sweepTron(options: TronSweepOptions): Promise<SweepEntry[]> {
  const { client, keys, destination, contract = null, amounts, reserveSun = 0n, dryRun = true, onProgress = () => {} } = options;
  if (!isTronAddress(destination)) throw new TronError("The destination must be a TRON address starting with T.");
  const results: SweepEntry[] = [];
  for (const key of keys) {
    const base = { index: key.index, address: key.address };
    onProgress(base);
    if (key.address === destination) {
      results.push({ ...base, status: "skipped", reason: "this is the destination address" });
      continue;
    }
    try {
      const account = await accountStatus(client, key.address);
      const balance = contract ? await tokenBalance(client, contract, key.address) : account.balanceSun;
      if (!account.activated) {
        results.push({
          ...base,
          status: "skipped",
          amountAtomic: balance.toString(),
          needsActivation: true,
          reason: balance > 0n ? "not activated on chain: it holds a balance but cannot send until it receives some TRX" : "not activated on chain",
        });
        continue;
      }
      let reserve = contract ? 0n : reserveSun;
      if (reserve > 0n && (await freeBandwidth(client, key.address)) >= TRON_TRANSFER_BANDWIDTH) reserve = 0n;
      const spendable = balance > reserve ? balance - reserve : 0n;
      const cap = amounts?.get(key.address);
      if (options.exact && cap !== undefined && cap > spendable) throw new TronError(contract ? "Not enough of the token." : "Not enough TRX.");
      const sending = cap === undefined || cap > spendable ? spendable : cap;
      if (sending <= 0n) {
        results.push({ ...base, status: "skipped", reason: balance === 0n ? "zero balance" : "balance below the reserve" });
        continue;
      }
      const partial = sending < balance;
      if (dryRun) {
        const fee = contract ? await tronFee(client, key.address, [{ to: destination, amount: sending, contract }]) : 0n;
        if (fee > account.balanceSun) {
          const missing = fee - account.balanceSun;
          results.push({ ...base, status: "skipped", amountAtomic: sending.toString(), neededAtomic: missing.toString(), reason: `needs ${formatAtomic((missing + 9_999n) / 10_000n * 10_000n, 6)} TRX more for the network fee` });
          continue;
        }
        results.push({ ...base, status: "simulated", amountAtomic: sending.toString(), partial });
        continue;
      }
      const transfer: Omit<TronTransfer, "from"> = { to: destination, amount: sending, contract };
      if (options.feeLimitSun !== undefined) transfer.feeLimitSun = options.feeLimitSun;
      const txHash = await sendTron(client, key, transfer);
      results.push({ ...base, status: "sent", amountAtomic: sending.toString(), partial, txHash });
    } catch (error) {
      results.push({ ...base, status: "failed", reason: (error as Error).message, ...(error instanceof BroadcastLost ? { unsure: true, txHash: error.txHash } : {}) });
    }
  }
  if (dryRun) return results;
  // Looked at after everything has left, so that each one does not hold back the next.
  const settled: SweepEntry[] = [];
  for (const entry of results) settled.push(await tronOutcome(client, entry, options.wait));
  return settled;
}

export async function fundAndActivate(options: {
  client: TronClient;
  feeWallet: SpendingKey;
  targets: readonly { index: number | null; address: string }[];
  amountSun: bigint;
  dryRun?: boolean;
  confirmTimeoutMs?: number;
  onProgress?: (entry: { address: string; index: number | null }) => void;
}): Promise<SweepEntry[]> {
  const { client, feeWallet, targets, amountSun, dryRun = true, onProgress = () => {} } = options;
  if (amountSun <= 0n) throw new TronError("The funding amount must be greater than zero.");
  if (!targets.length) return [];
  const fee = await accountStatus(client, feeWallet.address);
  if (!fee.activated) throw new TronError(`The fee wallet ${feeWallet.address} is not activated on chain. Send it TRX before it can fund anything.`);
  const total = amountSun * BigInt(targets.length);
  if (fee.balanceSun < total) {
    throw new TronError(`The fee wallet holds ${fee.balanceSun} sun but funding ${targets.length} address(es) needs ${total} sun. Nothing has been sent.`);
  }
  const results: SweepEntry[] = [];
  for (const target of targets) {
    onProgress(target);
    if (dryRun) {
      results.push({ ...target, status: "simulated", amountAtomic: amountSun.toString() });
      continue;
    }
    try {
      const txHash = await sendTron(client, feeWallet, { to: target.address, amount: amountSun });
      results.push(await tronOutcome(client, { ...target, status: "sent", amountAtomic: amountSun.toString(), txHash }, options.confirmTimeoutMs === undefined ? {} : { timeoutMs: options.confirmTimeoutMs }));
    } catch (error) {
      results.push({ ...target, status: "failed", reason: (error as Error).message });
    }
  }
  return results;
}
