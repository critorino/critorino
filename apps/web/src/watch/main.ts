import { readBalance, readReferenced, trackBalance, usesReference, type BalanceTrack } from "@critorino/chains/deposit";
import type { MoneroWatch } from "@critorino/chains/monero";
import { followMonero, isUsable, type MoneroProgress } from "@critorino/chains/monero-watch";
import { formatAtomic } from "@critorino/core/amounts";
import { decimalsFor, networksFor } from "@critorino/core/networks";

import { keep, recall } from "../lib/store.ts";

export interface WatchedRequest {
  order: string;
  label: string;
  mainnet: boolean;
  until: number;
  rails: { network: string; asset: string; address: string; reference?: string }[];
  /** With it this device can see the Monero payments of a request, which nobody else can. */
  monero?: { watch: MoneroWatch; index: number; createdAt: number };
}

interface WatchBridge {
  list(): string;
  arrived(order: string, title: string, text: string): void;
  idle(): void;
}

declare global {
  interface Window {
    CritorinoWatch?: WatchBridge;
  }
}

const EVERY_MS = 60_000;
const STARTS_KEY = "critorino.watch.starts.v1";
const tracks = new Map<string, BalanceTrack>();
/** What each address held when its request began or was last announced. A phone may close this page and open it again: what was paid
    in between has to count, and what was already announced must not count twice. */
const starts = new Map(Object.entries(recall<Record<string, { until: number; held: Record<string, string> }>>(STARTS_KEY) ?? {}));

function remember({ order, until }: WatchedRequest, place: string, held: bigint): void {
  const before = starts.get(order)?.held;
  if (before?.[place] === String(held)) return;
  starts.set(order, { until, held: { ...before, [place]: String(held) } });
  keep(STARTS_KEY, Object.fromEntries(starts));
}

async function check(request: WatchedRequest, bridge: WatchBridge): Promise<void> {
  const networks = networksFor(request.mainnet ? "mainnet" : "testnet");
  for (const rail of request.rails) {
    const network = networks.find((item) => item.id === rail.network);
    if (!network) continue;
    const token = network.nativeAssets.includes(rail.asset) ? null : network.tokens[rail.asset] ?? null;
    if (!token && !network.nativeAssets.includes(rail.asset)) continue;
    const target = { network, address: rail.address, token, reference: rail.reference ?? null };
    // A Solana link has its own reference, so whatever arrives under it is this payment.
    const own = usesReference(target);
    const reading = own ? await readReferenced(target, new Map()) : await readBalance(target);
    if (!reading) continue;
    const place = `${rail.network}:${rail.asset}:${rail.address}:${rail.reference ?? ""}`;
    const key = `${request.order} ${place}`;
    const start = starts.get(request.order)?.held[place] ?? (own ? "0" : undefined);
    const next = trackBalance(tracks.get(key) ?? { baseline: start === undefined ? null : BigInt(start), dip: null }, reading, Date.now());
    tracks.set(key, next);
    if (next.baseline !== null) remember(request, place, next.baseline);
    if (!next.arrived || next.arrived <= 0n) continue;
    tracks.set(key, { baseline: reading.total, dip: null });
    remember(request, place, reading.total);
    bridge.arrived(request.order, `${formatAtomic(next.arrived, decimalsFor(network, rail.asset))} ${rail.asset} arrived`, `${request.order} on ${network.label}. Open the app to check it.`);
    return;
  }
}

let moneroRead: MoneroProgress | null = null;
const moneroKnown = new Set<string>();

async function checkMonero(open: readonly WatchedRequest[], bridge: WatchBridge): Promise<void> {
  const network = networksFor("mainnet").find((item) => item.kind === "MONERO");
  const requests = open.flatMap((request) => (request.monero && request.rails.some((rail) => rail.network === network?.id) ? [{ ...request.monero, request }] : []));
  if (!network || !requests[0]) return;
  moneroRead = await followMonero({ nodes: { urls: network.rpcUrls }, watch: requests[0].watch, requests, before: moneroRead, known: moneroKnown });
  for (const { index, request } of requests) {
    const total = moneroRead.payments.filter((payment) => payment.index === index && isUsable(payment)).reduce((sum, payment) => sum + BigInt(payment.amount), 0n);
    if (total > 0n) bridge.arrived(request.order, `${formatAtomic(total, decimalsFor(network, "XMR"))} XMR arrived`, `${request.order} on ${network.label}. Open the app to check it.`);
  }
}

async function tick(): Promise<void> {
  const bridge = window.CritorinoWatch;
  if (!bridge) return;
  const open = (JSON.parse(bridge.list()) as WatchedRequest[]).filter((request) => request.until > Date.now());
  for (const [order, { until }] of starts) if (until <= Date.now()) starts.delete(order);
  if (!open.length) {
    bridge.idle();
    return;
  }
  for (const request of open) await check(request, bridge).catch(() => undefined);
  await checkMonero(open, bridge).catch(() => undefined);
  window.setTimeout(() => void tick(), EVERY_MS);
}

void tick();
