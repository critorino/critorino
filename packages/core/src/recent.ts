import { parseAmountToAtomic } from "./amounts.ts";
import { decimalsFor, type Network } from "./networks.ts";
import { availableCoins, type ChainEnv, type PaymentPayload } from "./paylink.ts";

export type RecentKind = "request" | "purchase" | "swap";
export type RecentStatus = "open" | "partial" | "arrived" | "paid" | "expired" | "done" | "refunded" | "failed";

/** One coin on one network that a request accepts, and what its address held when the request was made. */
export interface RecentRail {
  network: string;
  asset: string;
  address: string;
  reference?: string;
  /** Smallest unit. Null when the price is in dollars and the coin's own price moves. */
  due: string | null;
  baseline: string | null;
}

/** Something done on this device without a wallet. It never leaves the device. */
export interface RecentEntry {
  kind: RecentKind;
  id: string;
  title: string;
  amount: string;
  env: ChainEnv;
  createdAt: number;
  expiresAt: number | null;
  status: RecentStatus;
  url?: string;
  rails?: RecentRail[];
  arrived?: string;
  /** Networks it accepts whose payments cannot be seen from here. */
  elsewhere?: string;
}

export const RECENT_MAX = 50;
const KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const LATE_MS = 24 * 60 * 60 * 1000;
const UNDATED_MS = 7 * 24 * 60 * 60 * 1000;
const DOLLAR_COINS = new Set(["USDC", "USDT"]);
const KINDS = new Set<string>(["request", "purchase", "swap"]);
const STATUSES = new Set<string>(["open", "partial", "arrived", "paid", "expired", "done", "refunded", "failed"]);

export const railKey = (rail: Pick<RecentRail, "network" | "asset" | "address">): string => `${rail.network}:${rail.asset}:${rail.address}`;

export function requestRails(payload: PaymentPayload, networks: readonly Network[]): RecentRail[] {
  return availableCoins(payload).flatMap(({ coin, rails }) => rails.flatMap((id): RecentRail[] => {
    const network = networks.find((entry) => entry.id === id);
    const address = payload.r[id];
    // What arrives in Monero is seen only with its owner's view key, which this list does not have.
    if (!network || !address || network.receiveOnly) return [];
    const decimals = decimalsFor(network, coin);
    const exact = payload.q !== undefined ? parseAmountToAtomic(payload.q, decimals) : null;
    const dollars = payload.q === undefined && DOLLAR_COINS.has(coin) ? parseAmountToAtomic(payload.a, decimals) : null;
    const due = exact ?? (dollars === null ? null : (dollars * 99n) / 100n);
    return [{ network: id, asset: coin, address, ...(id === "SOLANA" && payload.f ? { reference: payload.f } : {}), due: due === null ? null : String(due), baseline: id === "SOLANA" && payload.f ? "0" : null }];
  }));
}

/** Whether it is still worth asking the network: open, or closed so recently that a late payment may arrive. */
export function worthChecking(entry: RecentEntry, now: number): boolean {
  if (entry.kind !== "request") return entry.status === "open" && now - entry.createdAt < UNDATED_MS;
  if (entry.status === "paid") return false;
  return now < (entry.expiresAt === null ? entry.createdAt + UNDATED_MS : entry.expiresAt + LATE_MS);
}

/** Takes one reading of each address. A rail that did not answer keeps what was known. */
export function readRequest(entry: RecentEntry, totals: ReadonlyMap<string, bigint>, now: number): RecentEntry {
  let status: RecentStatus = entry.expiresAt !== null && entry.expiresAt <= now ? "expired" : "open";
  let arrived = "";
  const rails = (entry.rails ?? []).map((rail) => {
    const total = totals.get(railKey(rail));
    if (total === undefined) return rail;
    if (rail.baseline === null) return { ...rail, baseline: String(total) };
    const extra = total - BigInt(rail.baseline);
    if (extra <= 0n) return rail;
    const found: RecentStatus = rail.due === null ? "arrived" : extra * 1000n >= BigInt(rail.due) * 999n ? "paid" : "partial";
    if (!arrived || found === "paid") {
      status = found;
      arrived = `${railKey(rail)}:${extra}`;
    }
    return rail;
  });
  const known = entry.status === "partial" || entry.status === "arrived";
  if (!arrived && known) return { ...entry, rails };
  const { arrived: _before, ...rest } = entry;
  return { ...rest, rails, status, ...(arrived ? { arrived } : {}) };
}

export function normaliseRecent(raw: unknown): RecentEntry[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is RecentEntry => {
    const item = entry as Partial<RecentEntry> | null;
    return Boolean(item) && typeof item === "object" && KINDS.has(String(item?.kind)) && STATUSES.has(String(item?.status))
      && typeof item?.id === "string" && typeof item.title === "string" && typeof item.amount === "string" && typeof item.createdAt === "number"
      && (item.expiresAt === null || typeof item.expiresAt === "number") && (item.env === "mainnet" || item.env === "testnet")
      && (item.rails === undefined || Array.isArray(item.rails)) && (item.url === undefined || typeof item.url === "string");
  });
}

export function putRecent(list: readonly RecentEntry[], entry: RecentEntry, now: number, replacing: string | null = null): RecentEntry[] {
  const others = list.filter((item) => !(item.kind === entry.kind && (item.id === entry.id || item.id === replacing)));
  return [entry, ...others].filter((item) => worthChecking(item, now) || now - item.createdAt < KEEP_MS).slice(0, RECENT_MAX);
}
