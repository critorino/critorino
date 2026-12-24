export type ChainKind = "EVM" | "BITCOIN" | "TRON" | "SOLANA" | "MONERO";

export interface NetworkConfig {
  id: string;
  kind: ChainKind;
  label: string;
  rpcUrls?: string[];
  historyApi?: string | null;
  nativeAssets?: string[];
  /** The coins a payment request can ask for here. */
  assets?: string[];
  tokens?: Record<string, string>;
  tokenDecimals?: Record<string, number>;
  explorer?: { tx?: string; address?: string };
}

export type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export class ChainReadError extends Error {
  override name = "ChainReadError";
}

export async function readJson(fetcher: Fetch, url: string, source: string, init?: RequestInit): Promise<unknown> {
  let response: Response;
  try {
    response = await fetcher(url, init);
  } catch (error) {
    throw new ChainReadError(`${source} could not be reached: ${(error as Error).message}`);
  }
  if (!response.ok) throw new ChainReadError(`${source} returned ${response.status}`);
  try {
    return await response.json();
  } catch {
    throw new ChainReadError(`${source} returned something that is not JSON`);
  }
}

export interface SweepEntry {
  index: number | null;
  address: string;
  status: "sent" | "simulated" | "skipped" | "failed";
  asset?: string;
  amountAtomic?: string;
  partial?: boolean;
  txHash?: string;
  confirmed?: boolean;
  reason?: string;
  needsActivation?: boolean;
  neededAtomic?: string;
  /** The most the network can take for it, in its own coin. */
  feeAtomic?: string;
  /** The answer was lost after sending began, so it may have gone out. Look at the blockchain before sending it again. */
  unsure?: boolean;
}
