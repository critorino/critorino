export type Direction = "in" | "out" | "internal";

export interface HistoryRow {
  txid: string;
  direction: Direction;
  asset: string;
  atomic: string;
  decimals: number;
  address: string;
  counterparty: string | null;
  confirmed: boolean;
  timestamp: number | null;
  networkId: string;
  networkLabel?: string;
  kind?: string;
  explorerUrl?: string | null;
}

export interface WatchedAddress {
  index: number;
  address: string;
}

export type AddressesByNetwork = Map<string, WatchedAddress[]>;

export function rowAtomic(row: Pick<HistoryRow, "atomic">): bigint {
  return BigInt(row.atomic);
}

export function rescaleAtomic(value: bigint, from: number, to: number): bigint {
  if (from === to) return value;
  if (from < to) return value * 10n ** BigInt(to - from);
  return value / 10n ** BigInt(from - to);
}

export function newestFirst<T extends { timestamp: number | null }>(rows: T[]): T[] {
  return [...rows].sort((left, right) => (right.timestamp ?? Number.MAX_SAFE_INTEGER) - (left.timestamp ?? Number.MAX_SAFE_INTEGER));
}

export function collapseInternal(rows: HistoryRow[]): HistoryRow[] {
  const groups = new Map<string, HistoryRow[]>();
  for (const row of rows) {
    const key = `${row.networkId}|${row.txid}|${row.asset}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const collapsed: HistoryRow[] = [];
  for (const group of groups.values()) {
    const outgoing = group.find((row) => row.direction === "out");
    const incoming = group.find((row) => row.direction === "in");
    if (group.length > 1 && outgoing && incoming) {
      collapsed.push({ ...incoming, direction: "internal", address: outgoing.address, counterparty: incoming.address });
    } else {
      collapsed.push(...group);
    }
  }
  return newestFirst(collapsed);
}
