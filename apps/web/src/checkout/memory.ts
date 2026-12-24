import { brandDigest } from "@critorino/core/brand";
import type { CoinId, NetworkId, PaymentPayload } from "@critorino/core/paylink";
import type { SwapSession, SwapTarget } from "@critorino/core/swap";

import { keep, recall } from "../lib/store.ts";

/* What this browser already did about a payment link. A phone often loads the page again when the person comes back from their
   wallet app, and it must not ask for the money a second time. It is told apart by who is paid, for what and how much, because
   two shops can use the same order number. */

export interface Quote {
  amount: string;
  rate: number | null;
  live: boolean;
  at: number;
}

export interface Started {
  coin: CoinId;
  network: NetworkId;
  quote: Quote;
  /** What the address held when the payment began, in the smallest unit. */
  baseline: string | null;
  /** Given by the customer's own wallet. */
  txid: string | null;
}

/** How a payment ended, or that it was sent, as the page said it. */
export interface Outcome {
  settled: boolean;
  title: string;
  body: string;
  extra: string;
  label: string;
  reference: string;
  href: string | null;
}

export interface Memory {
  at: number;
  started?: Started | undefined;
  outcome?: Outcome | undefined;
  /** The codes of a private payment that was seen and not confirmed yet. They prove it and cannot move money. */
  proof?: { id: string; key: string } | undefined;
  card?: { id: string; url: string } | undefined;
  swap?: { session: SwapSession; target: SwapTarget } | undefined;
}

const KEY = "critorino.pay.v1";
const MOST = 20;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** An address can be used for another order later, so what it held is trusted only for a while after the page was last open. */
const STARTED_MS = 60 * MINUTE;
const WAITING_MS = 3 * DAY;
const SETTLED_MS = 30 * DAY;

const all = (): Record<string, Memory> => recall<Record<string, Memory>>(KEY) ?? {};

export function remembered(payload: PaymentPayload, now = Date.now()): Memory | null {
  const kept = all()[brandDigest(payload)];
  if (!kept || typeof kept.at !== "number") return null;
  const age = now - kept.at;
  if (kept.outcome?.settled) return age < SETTLED_MS ? kept : null;
  if (kept.card || kept.swap || kept.outcome) return age < WAITING_MS ? kept : null;
  return kept.started && age < STARTED_MS ? kept : null;
}

export function remember(payload: PaymentPayload, change: Omit<Memory, "at">, now = Date.now()): void {
  const [list, id] = [all(), brandDigest(payload)];
  const others = Object.entries(list).filter(([other, kept]) => other !== id && now - kept.at < SETTLED_MS).sort(([, a], [, b]) => b.at - a.at).slice(0, MOST - 1);
  keep(KEY, Object.fromEntries([[id, { ...list[id], ...change, at: now }], ...others]));
}
