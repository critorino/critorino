import * as btc from "@scure/btc-signer";
import { SigningKey, getBytes } from "ethers";

import { bitcoinAddressFromPublicKey, isBitcoinAddress, type SpendingKey } from "./keys.ts";
import { ChainReadError, type Fetch } from "./types.ts";

export const DUST_LIMIT = 546n;
export const MAX_FEE_RATE = 1000;
const TIMEOUT_MS = 10_000;
const VBYTES_PER_INPUT = 68;
const VBYTES_OVERHEAD = 11;
/** The change goes back to an address of ours, which starts with bc1q. */
const CHANGE_VBYTES = 31;

export class BitcoinError extends Error {
  override name = "BitcoinError";
}

export interface EsploraClient {
  get(path: string): Promise<Response>;
  post(path: string, body: string): Promise<Response>;
}

export interface Utxo {
  txid: string;
  vout: number;
  value: bigint;
  confirmed: boolean;
  address: string;
}

export interface SpendPlan {
  inputs: Utxo[];
  destination: string;
  sendSats: bigint;
  changeAddress: string | null;
  changeSats: bigint;
  feeSats: bigint;
  feeRate: number;
  sweepAll: boolean;
  /** Several people paid at once. Then sendSats is their total and destination the first of them. */
  payouts?: Payout[];
}

export interface SignedTransaction {
  hex: string;
  txid: string;
  vsize: number;
  effectiveFeeRate: number;
}

export function esploraClient(apiBases: readonly string[], fetcher: Fetch = fetch): EsploraClient {
  const hosts = apiBases.map((host) => host.trim().replace(/\/+$/, "")).filter(Boolean);
  if (!hosts.length) throw new BitcoinError("No Bitcoin endpoint is configured.");
  const call = async (path: string, init?: RequestInit): Promise<Response> => {
    let lastError = "unknown error";
    for (const host of hosts) {
      let response: Response;
      try {
        response = await fetcher(`${host}/api${path}`, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
      } catch (error) {
        lastError = `${host} could not be reached: ${(error as Error).message}`;
        continue;
      }
      if (response.ok) return response;
      if (response.status >= 400 && response.status < 500 && response.status !== 429) {
        throw new BitcoinError(`${path} responded ${response.status}: ${(await response.text()).slice(0, 160)}`);
      }
      lastError = `${host} responded ${response.status}`;
    }
    throw new ChainReadError(`No Bitcoin endpoint answered (${hosts.length} tried): ${lastError}`);
  };
  return {
    get: (path) => call(path),
    post: (path, body) => call(path, { method: "POST", headers: { "Content-Type": "text/plain" }, body }),
  };
}

function bitcoinNetwork(mainnet: boolean): typeof btc.NETWORK {
  return mainnet ? btc.NETWORK : btc.TEST_NETWORK;
}

export async function fetchUtxos(client: EsploraClient, address: string): Promise<Utxo[]> {
  const list: unknown = await (await client.get(`/address/${encodeURIComponent(address)}/utxo`)).json();
  if (!Array.isArray(list)) throw new ChainReadError("The Bitcoin API returned no UTXO list.");
  return list.map((entry: { txid?: unknown; vout?: unknown; value?: unknown; status?: { confirmed?: unknown } }) => {
    if (typeof entry.txid !== "string" || !/^[0-9a-f]{64}$/.test(entry.txid) || typeof entry.vout !== "number" || typeof entry.value !== "number" || !Number.isSafeInteger(entry.value)) {
      throw new ChainReadError("The Bitcoin API returned a malformed UTXO.");
    }
    return { txid: entry.txid, vout: entry.vout, value: BigInt(entry.value), confirmed: entry.status?.confirmed === true, address };
  });
}

export async function fetchFeeRate(client: EsploraClient, target: "fastestFee" | "halfHourFee" | "hourFee" = "halfHourFee"): Promise<number | null> {
  try {
    const fees = (await (await client.get("/v1/fees/recommended")).json()) as Record<string, unknown>;
    const rate = fees[target];
    return typeof rate === "number" && Number.isFinite(rate) && rate > 0 ? Math.ceil(rate) : null;
  } catch {
    return null;
  }
}

export async function broadcast(client: EsploraClient, hex: string): Promise<string> {
  return (await (await client.post("/tx", hex)).text()).trim();
}

/** Each kind of address takes its own room. Counting short would put the fee under the rate asked for, and nodes refuse it when that rate is the lowest. */
const outputVbytes = (address: string): number => (!/^(?:bc|tb|bcrt)1/i.test(address) ? 34 : address.length > 50 ? 43 : 31);

const sizeOf = (inputs: number, receivers: readonly string[], change: boolean): number =>
  VBYTES_OVERHEAD + inputs * VBYTES_PER_INPUT + receivers.reduce((sum, address) => sum + outputVbytes(address), 0) + (change ? CHANGE_VBYTES : 0);

const receiversOf = (plan: Pick<SpendPlan, "destination" | "payouts">): string[] => (plan.payouts?.length ? plan.payouts.map(({ to }) => to) : [plan.destination]);

export function checkFeeRate(feeRate: number): void {
  if (!Number.isFinite(feeRate) || feeRate < 1) throw new BitcoinError("The fee rate must be at least 1 sat/vB.");
  if (feeRate > MAX_FEE_RATE) throw new BitcoinError(`A fee rate of ${feeRate} sat/vB is above the ${MAX_FEE_RATE} sat/vB safety limit. Check the fee source.`);
}

export interface Payout {
  to: string;
  amount: bigint;
}

export function planSpend(options: { utxos: readonly Utxo[]; destination: string; amountSats: bigint | null; feeRate: number; changeAddress?: string | null; payouts?: readonly Payout[] }): SpendPlan {
  const { utxos, destination, feeRate, payouts = [] } = options;
  const amountSats = payouts.length ? payouts.reduce((sum, line) => sum + line.amount, 0n) : options.amountSats;
  const receivers = receiversOf({ destination, payouts: [...payouts] });
  const feeFor = (inputs: number, change: boolean): bigint => BigInt(Math.ceil(sizeOf(inputs, receivers, change) * feeRate));
  checkFeeRate(feeRate);
  if (!utxos.length) throw new BitcoinError("No spendable outputs were found on these addresses.");
  const total = utxos.reduce((sum, utxo) => sum + utxo.value, 0n);

  if (amountSats === null) {
    const fee = feeFor(utxos.length, false);
    const send = total - fee;
    if (send <= DUST_LIMIT) throw new BitcoinError(`The balance of ${total} sats cannot cover the ${fee} sat fee.`);
    return { inputs: [...utxos], destination, sendSats: send, changeAddress: null, changeSats: 0n, feeSats: fee, feeRate, sweepAll: true };
  }
  if (payouts.some((line) => line.amount <= DUST_LIMIT)) throw new BitcoinError(`Every amount must be above the ${DUST_LIMIT} sat dust limit.`);
  if (amountSats <= DUST_LIMIT) throw new BitcoinError(`The amount must be above the ${DUST_LIMIT} sat dust limit.`);

  const sorted = [...utxos].sort((left, right) => (right.value > left.value ? 1 : right.value < left.value ? -1 : 0));
  const inputs: Utxo[] = [];
  let gathered = 0n;
  for (const utxo of sorted) {
    inputs.push(utxo);
    gathered += utxo.value;
    if (gathered >= amountSats + feeFor(inputs.length, true)) break;
  }
  let fee = feeFor(inputs.length, true);
  let change = gathered - amountSats - fee;
  if (change < 0n) throw new BitcoinError(`Not enough funds: ${amountSats + fee} sats needed (${amountSats} plus ${fee} fee), ${gathered} available.`);
  if (change <= DUST_LIMIT) {
    fee += change;
    change = 0n;
  }
  const changeAddress = change > 0n ? (options.changeAddress ?? inputs[0]!.address) : null;
  return { inputs, destination, sendSats: amountSats, changeAddress, changeSats: change, feeSats: fee, feeRate, sweepAll: false, ...(payouts.length ? { payouts: [...payouts] } : {}) };
}

function assertBalanced(plan: SpendPlan): void {
  const inputs = plan.inputs.reduce((sum, utxo) => sum + utxo.value, 0n);
  if (inputs - plan.sendSats - plan.changeSats !== plan.feeSats) throw new BitcoinError("The transaction does not balance. Refusing to sign.");
  if (plan.feeSats > plan.sendSats) throw new BitcoinError("The fee would be larger than the amount sent. Refusing to sign.");
}

async function signedPlan(plan: SpendPlan, keys: readonly SpendingKey[], mainnet: boolean, dryRun: boolean): Promise<SignedTransaction> {
  const signer = keys[0]?.signer;
  if (!signer) return signPlan(plan, keys, mainnet);
  assertBalanced(plan);
  const signed = dryRun
    ? { hex: "", txid: "", vsize: sizeOf(plan.inputs.length, receiversOf(plan), plan.changeSats > 0n) }
    : await signer.bitcoin({
      inputs: plan.inputs.map(({ txid, vout, value, address }) => ({ txid, vout, value: value.toString(), address })),
      sendSats: plan.sendSats.toString(),
      changeSats: plan.changeSats.toString(),
      changeAddress: plan.changeAddress,
      ...(plan.payouts ? { payouts: plan.payouts.map((line) => ({ to: line.to, amount: line.amount.toString() })) } : {}),
    });
  return { ...signed, effectiveFeeRate: Number(plan.feeSats) / signed.vsize };
}

export function signPlan(plan: SpendPlan, keys: readonly SpendingKey[], mainnet: boolean): SignedTransaction {
  const network = bitcoinNetwork(mainnet);
  if (!isBitcoinAddress(plan.destination, mainnet)) throw new BitcoinError("The destination is not a valid Bitcoin address for this network.");
  const byAddress = new Map(keys.map((key) => [key.address, key]));
  const tx = new btc.Transaction();
  const signers: Uint8Array[] = [];
  for (const utxo of plan.inputs) {
    const key = byAddress.get(utxo.address);
    if (!key) throw new BitcoinError(`No key was given for ${utxo.address}. Refusing to sign.`);
    const publicKey = getBytes(new SigningKey(key.privateKey).compressedPublicKey);
    if (bitcoinAddressFromPublicKey(publicKey, mainnet) !== utxo.address) throw new BitcoinError(`The key for ${utxo.address} does not control it. Refusing to sign.`);
    tx.addInput({ txid: utxo.txid, index: utxo.vout, witnessUtxo: { script: btc.p2wpkh(publicKey, network).script, amount: utxo.value } });
    signers.push(getBytes(key.privateKey));
  }
  if (plan.payouts && plan.payouts.reduce((sum, line) => sum + line.amount, 0n) !== plan.sendSats) throw new BitcoinError("The amounts do not add up. Refusing to sign.");
  for (const line of plan.payouts ?? [{ to: plan.destination, amount: plan.sendSats }]) tx.addOutputAddress(line.to, line.amount, network);
  if (plan.changeSats > 0n && plan.changeAddress) tx.addOutputAddress(plan.changeAddress, plan.changeSats, network);
  assertBalanced(plan);
  signers.forEach((privateKey, position) => tx.signIdx(privateKey, position));
  signers.forEach((privateKey) => privateKey.fill(0));
  tx.finalize();
  return { hex: tx.hex, txid: tx.id, vsize: tx.vsize, effectiveFeeRate: Number(plan.feeSats) / tx.vsize };
}

export interface BitcoinSweepResult {
  plan: SpendPlan;
  pending: Utxo[];
  signed: SignedTransaction;
  broadcast: boolean;
  reportedTxid: string | null;
}

export async function sweepBitcoin(options: {
  client: EsploraClient;
  keys: readonly SpendingKey[];
  destination: string;
  mainnet: boolean;
  amountSats?: bigint | null;
  /** Pay several people in one transaction. `destination` is then the first of them. */
  payouts?: readonly Payout[];
  feeRate?: number | null;
  dryRun?: boolean;
  onProgress?: (entry: { address: string; index: number | null; found: number }) => void;
}): Promise<BitcoinSweepResult> {
  const { client, keys, destination, mainnet, amountSats = null, dryRun = true, onProgress = () => {} } = options;
  if (!isBitcoinAddress(destination, mainnet)) throw new BitcoinError("The destination is not a valid Bitcoin address for this network.");
  const feeRate = options.feeRate ?? (await fetchFeeRate(client));
  if (feeRate === null) throw new BitcoinError("The current fee rate could not be read. Enter one in sat/vB to continue.");
  const spendable: Utxo[] = [];
  const pending: Utxo[] = [];
  for (const key of keys) {
    const utxos = await fetchUtxos(client, key.address);
    for (const utxo of utxos) (utxo.confirmed ? spendable : pending).push(utxo);
    onProgress({ address: key.address, index: key.index, found: utxos.length });
  }
  if (!spendable.length && pending.length) {
    const total = pending.reduce((sum, utxo) => sum + utxo.value, 0n);
    throw new BitcoinError(`Found ${pending.length} unconfirmed output(s) worth ${total} sats. Wait for at least one confirmation before moving them.`);
  }
  for (const { to } of options.payouts ?? []) if (!isBitcoinAddress(to, mainnet)) throw new BitcoinError(`${to} is not a valid Bitcoin address for this network.`);
  const plan = planSpend({ utxos: spendable, destination, amountSats, feeRate, ...(options.payouts ? { payouts: options.payouts } : {}) });
  const signed = await signedPlan(plan, keys, mainnet, dryRun);
  if (dryRun) return { plan, pending, signed, broadcast: false, reportedTxid: null };
  try {
    return { plan, pending, signed, broadcast: true, reportedTxid: await broadcast(client, signed.hex) };
  } catch (error) {
    // Refused by an endpoint, or no answer from any: only the second may have gone out.
    if (error instanceof ChainReadError) return { plan, pending, signed, broadcast: true, reportedTxid: null };
    throw error;
  }
}
