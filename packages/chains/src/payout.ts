import type { Provider } from "ethers";

import { esploraClient, sweepBitcoin, type Payout } from "./bitcoin.ts";
import { gasOffer, openEvm, sweepEvm } from "./evm.ts";
import type { SpendingKey } from "./keys.ts";
import { sweepSolana } from "./solana-send.ts";
import { accountStatus, sweepTron, tronClient, tronFee } from "./tron.ts";
import type { ChainKind, Fetch, SweepEntry } from "./types.ts";

export interface PayoutNetwork {
  id: string;
  kind: ChainKind;
  label: string;
  chainId: number | null;
  rpcUrls: string[];
}

export interface PayoutOptions {
  network: PayoutNetwork;
  /** The one address that pays. */
  from: SpendingKey;
  token: string | null;
  asset: string;
  decimals: number;
  mainnet: boolean;
  lines: readonly Payout[];
  maxGasPriceWei?: bigint | null;
  feeRate?: number | null;
  /** Called with "sending" before anything leaves, so what was started is on record even if the page closes. */
  onLine: (position: number, state: "sending" | SweepEntry) => Promise<void> | void;
  fetcher?: Fetch;
}

/** One line at a time, for the exact amount. A line that fails does not hold back the rest. */
async function send(options: PayoutOptions, line: Payout, dryRun: boolean, provider: Provider | null): Promise<SweepEntry> {
  const { network, from, token, asset, decimals } = options;
  const common = { keys: [from], destination: line.to, amounts: new Map([[from.address, line.amount]]), exact: true, dryRun };
  const only = (entries: SweepEntry[]): SweepEntry => entries[0] ?? { index: from.index, address: from.address, status: "failed", reason: "Nothing was sent." };
  if (network.kind === "TRON") return only(await sweepTron({ ...common, client: tronClient(network.rpcUrls, options.fetcher), contract: token }));
  if (network.kind === "SOLANA") return only(await sweepSolana({ ...common, urls: network.rpcUrls, mint: token, decimals, asset, ...(options.fetcher ? { fetcher: options.fetcher } : {}) }));
  if (!provider || network.chainId === null) throw new Error(`${network.label} cannot pay a list one by one.`);
  return only(await sweepEvm({ ...common, provider, chainId: network.chainId, token, asset, ...(options.maxGasPriceWei ? { maxGasPriceWei: options.maxGasPriceWei } : {}) }));
}

const open = ({ network }: PayoutOptions): Promise<Provider | null> => (network.kind === "EVM" && network.chainId !== null ? openEvm(network.rpcUrls, network.chainId) : Promise.resolve(null));

async function bitcoin(options: PayoutOptions, dryRun: boolean) {
  return sweepBitcoin({ client: esploraClient(options.network.rpcUrls, options.fetcher), keys: [options.from], destination: options.lines[0]!.to, mainnet: options.mainnet, payouts: options.lines, feeRate: options.feeRate ?? null, dryRun });
}

const NEEDS_GAS = "The address that pays needs more of the network's own coin for the fees.";

export interface PayoutCheck {
  /** For each line, why it cannot be sent, or null. */
  problems: (string | null)[];
  /** The most the fees can be, in the network's own coin, where it can be known. */
  fee: bigint | null;
  gasPrice: bigint | null;
}

/** Asks the network about every line. Sends nothing. The total has to be checked against the balance by whoever calls. */
export async function checkPayout(options: PayoutOptions): Promise<PayoutCheck> {
  if (options.network.kind === "BITCOIN") {
    const { plan } = await bitcoin(options, true);
    return { problems: options.lines.map(() => null), fee: plan.feeSats, gasPrice: null };
  }
  const problems: (string | null)[] = [];
  let fee = 0n;
  const provider = await open(options);
  for (const line of options.lines) {
    const entry = await send(options, line, true, provider);
    problems.push(entry.status === "simulated" ? null : entry.reason ?? "The network would refuse it.");
    fee += BigInt(entry.feeAtomic ?? 0);
  }
  if (options.network.kind === "TRON" && !problems.some(Boolean)) {
    const client = tronClient(options.network.rpcUrls, options.fetcher);
    const fee = await tronFee(client, options.from.address, options.lines.map(({ to, amount }) => ({ to, amount, contract: options.token })));
    const total = options.token ? 0n : options.lines.reduce((sum, line) => sum + line.amount, 0n);
    const { balanceSun } = await accountStatus(client, options.from.address);
    return { problems: balanceSun < fee + total ? problems.map(() => NEEDS_GAS) : problems, fee, gasPrice: null };
  }
  if (!provider) return { problems, fee: null, gasPrice: null };
  const { price: gasPrice } = await gasOffer(provider);
  const held = await provider.getBalance(options.from.address);
  const total = options.token ? 0n : options.lines.reduce((sum, line) => sum + line.amount, 0n);
  if (held < fee + total) return { problems: problems.map((problem) => problem ?? NEEDS_GAS), fee, gasPrice };
  return { problems, fee, gasPrice };
}

export async function sendPayout(options: PayoutOptions): Promise<void> {
  if (options.network.kind === "BITCOIN") {
    for (let position = 0; position < options.lines.length; position += 1) await options.onLine(position, "sending");
    const base = { index: options.from.index, address: options.from.address };
    let entry: SweepEntry;
    try {
      const { signed, reportedTxid } = await bitcoin(options, false);
      entry = reportedTxid ? { ...base, status: "sent", txHash: reportedTxid } : { ...base, status: "failed", unsure: true, txHash: signed.txid, reason: "No answer came back." };
    } catch (error) {
      entry = { ...base, status: "failed", reason: (error as Error).message };
    }
    for (const [position, line] of options.lines.entries()) await options.onLine(position, { ...entry, amountAtomic: line.amount.toString() });
    return;
  }
  const provider = await open(options);
  for (const [position, line] of options.lines.entries()) {
    await options.onLine(position, "sending");
    await options.onLine(position, await send(options, line, false, provider));
  }
}
