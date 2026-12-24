import { readBalance, readReferenced, usesReference } from "@critorino/chains/deposit";
import { networksFor, type Network } from "@critorino/core/networks";
import type { NetworkId, PaymentPayload } from "@critorino/core/paylink";
import { purchaseState, swapState } from "@critorino/core/ramp";
import { normaliseRecent, putRecent, railKey, readRequest, requestRails, worthChecking, type RecentEntry, type RecentKind, type RecentStatus } from "@critorino/core/recent";
import { requestedText } from "@critorino/core/summary";

import type { WatchedRequest } from "../watch/main.ts";
import { native, watcher } from "./native.ts";
import type { ServedConfig } from "./site.ts";
import { forget, keep, recall } from "./store.ts";

const KEY = "critorino.recent.v1";
const WATCH_KEY = "critorino.watch.wallet.v1";
const WATCH_MS = 72 * 60 * 60 * 1000;

/** The person's own app or console. A public site remembers nothing unless asked. */
export const ownDevice = (served: ServedConfig | null): boolean => native() !== null || served?.console === true;

export const recentEntries = (): RecentEntry[] => normaliseRecent(recall(KEY));
const save = (entries: readonly RecentEntry[]): void => keep(KEY, entries);

export function clearRecent(): void {
  forget(KEY);
  syncWatch();
}

async function totals(entry: RecentEntry, networks: readonly Network[]): Promise<Map<string, bigint>> {
  const found = new Map<string, bigint>();
  await Promise.all((entry.rails ?? []).map(async (rail) => {
    const network = networks.find((item) => item.id === rail.network);
    if (!network) return;
    const target = { network, address: rail.address, token: network.tokens[rail.asset] ?? null, reference: rail.reference ?? null };
    const reading = usesReference(target) ? await readReferenced(target, new Map()) : await readBalance(target);
    if (reading) found.set(railKey(rail), reading.total);
  }));
  return found;
}

/** Remembers a request and what its addresses hold right now, so that only new money counts. */
export async function rememberRequest(payload: PaymentPayload, url: string, networks: readonly Network[], replacing: string | null): Promise<void> {
  const now = Date.now();
  const entry: RecentEntry = {
    kind: "request", id: payload.o, title: payload.t ?? payload.l, amount: requestedText(payload), env: payload.c, createdAt: now, expiresAt: payload.e, status: "open", url, rails: requestRails(payload, networks),
    ...(networks.some((network) => network.receiveOnly && payload.r[network.id as NetworkId]) ? { elsewhere: "Monero" } : {}),
  };
  save(putRecent(recentEntries(), entry, now, replacing));
  syncWatch();
  const started = readRequest(entry, await totals(entry, networks), now);
  if (recentEntries().some((item) => item.kind === "request" && item.id === entry.id)) save(putRecent(recentEntries(), started, now));
}

export function rememberExchange(kind: Exclude<RecentKind, "request">, id: string, title: string, amount: string): void {
  const now = Date.now();
  save(putRecent(recentEntries(), { kind, id, title, amount, env: "mainnet", createdAt: now, expiresAt: null, status: "open" }, now));
}

const EXCHANGE: Readonly<Record<string, RecentStatus>> = { done: "done", refunded: "refunded", failed: "failed", expired: "expired" };

/** Asks the networks and services about everything still open, and returns the list with what it learnt. */
export async function checkRecent(rampApi: string | null): Promise<RecentEntry[]> {
  const now = Date.now();
  const checked = await Promise.all(recentEntries().filter((entry) => worthChecking(entry, now)).map(async (entry): Promise<RecentEntry> => {
    try {
      if (entry.kind === "request") return readRequest(entry, await totals(entry, networksFor(entry.env)), now);
      if (!rampApi) return entry;
      const { status } = await (entry.kind === "purchase" ? purchaseState : swapState)(rampApi, entry.id);
      return { ...entry, status: EXCHANGE[status] ?? "open" };
    } catch {
      return entry;
    }
  }));
  if (!checked.length) return recentEntries();
  const byId = new Map(checked.map((entry) => [`${entry.kind}:${entry.id}`, entry]));
  const list = recentEntries().map((entry) => byId.get(`${entry.kind}:${entry.id}`) ?? entry);
  save(list);
  syncWatch();
  return list;
}

function watched(entry: RecentEntry): WatchedRequest {
  const until = Math.min(entry.expiresAt ?? entry.createdAt + WATCH_MS, entry.createdAt + WATCH_MS);
  return { order: entry.id, label: entry.title, mainnet: entry.env === "mainnet", until, rails: (entry.rails ?? []).map(({ network, asset, address, reference }) => ({ network, asset, address, ...(reference ? { reference } : {}) })) };
}

/** Gives the phone one list to watch: requests of the wallet, when there is one, and those made without it. */
export function syncWatch(wallet?: readonly WatchedRequest[]): void {
  const bridge = watcher();
  if (!bridge) return;
  if (wallet) keep(WATCH_KEY, wallet);
  const now = Date.now();
  const fromWallet = wallet ?? recall<WatchedRequest[]>(WATCH_KEY) ?? [];
  const others = recentEntries().filter((entry) => entry.kind === "request" && (entry.status === "open" || entry.status === "partial")).map(watched);
  bridge.watch(JSON.stringify([...fromWallet, ...others].filter((request) => request.until > now)));
}
