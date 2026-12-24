import assert from "node:assert/strict";
import { test } from "node:test";

import type { HistoryRow } from "../src/history-types.ts";
import {
  STATUS,
  cardFloor,
  invoiceFromPayload,
  invoiceIndices,
  isOpen,
  normaliseStoredInvoice,
  isEnough,
  isExcess,
  refundFor,
  rememberPaid,
  removeSettled,
  settle,
  upsertInvoice,
  worthReading,
  type Invoice,
} from "../src/invoices.ts";
import { toAtomic } from "../src/amounts.ts";
import { createPayload } from "../src/paylink.ts";

const deriveStatus = (...input: Parameters<typeof settle>) => settle(...input).status;

const ADDRESS = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const CREATED = 1_700_000_000_000;
const USDC_50 = { coin: "USDC", networkId: "ETHEREUM", atomic: "50000000", decimals: 6 };
/** A request for exactly 50 USDC, not for 50 dollars. */
const IN_USDC = { amountUsd: null, amountCoin: "50", coin: "USDC", expected: USDC_50 };
const HOUR = 3_600_000;

const invoice = (over: Partial<Invoice> = {}): Invoice => ({
  order: "CRT-4KTQ-9WHM",
  label: "Ana's Ceramics",
  amountUsd: 50,
  amountCoin: null,
  index: 7,
  chainEnv: "mainnet",
  addresses: { ETHEREUM: ADDRESS, BASE: ADDRESS },
  coin: null,
  network: null,
  expiresAt: null,
  createdAt: CREATED,
  url: null,
  expected: null,
  ...over,
});

const row = (over: Partial<HistoryRow> = {}): HistoryRow => ({
  txid: "0xaa",
  networkId: "ETHEREUM",
  address: ADDRESS,
  direction: "in",
  asset: "USDC",
  atomic: "50000000",
  decimals: 6,
  counterparty: null,
  confirmed: true,
  timestamp: CREATED + 60_000,
  ...over,
});

test("an invoice with nothing received is awaiting", () => {
  assert.equal(deriveStatus(invoice()), STATUS.AWAITING);
});

test("an unconfirmed payment reads as detected, not paid", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ confirmed: false })] }), STATUS.DETECTED);
});

test("an unconfirmed payment with no timestamp still reads as detected", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ confirmed: false, timestamp: null })] }), STATUS.DETECTED);
});

test("a confirmed row with no timestamp cannot prove it postdates the invoice", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ timestamp: null })] }), STATUS.AWAITING);
});

test("a confirmed payment reads as paid", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row()] }), STATUS.PAID);
});

test("an unconfirmed row outranks a confirmed one", () => {
  const status = deriveStatus(invoice(), { historyRows: [row(), row({ confirmed: false, timestamp: CREATED + 90_000 })] });
  assert.equal(status, STATUS.DETECTED);
});

test("money that arrived before the invoice existed does not settle it", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ timestamp: CREATED - 60_000 })] }), STATUS.AWAITING);
});

test("a payment on a rail this invoice does not offer is ignored", () => {
  const status = deriveStatus(invoice({ network: "ETHEREUM" }), {
    historyRows: [row({ networkId: "BASE", address: "0xSOMETHINGELSE" })],
  });
  assert.equal(status, STATUS.AWAITING);
});

test("less than the invoiced amount reads as underpaid", () => {
  assert.equal(deriveStatus(invoice({ ...IN_USDC }), { historyRows: [row({ atomic: "30000000" })] }), STATUS.UNDERPAID);
});

test("two partial payments adding up to the total settle the invoice", () => {
  const status = deriveStatus(invoice({ ...IN_USDC }), {
    historyRows: [row({ atomic: "20000000" }), row({ txid: "0xbb", atomic: "30000000", timestamp: CREATED + 120_000 })],
  });
  assert.equal(status, STATUS.PAID);
});

test("a hair under the amount is rounding, not a shortfall", () => {
  assert.equal(deriveStatus(invoice({ ...IN_USDC }), { historyRows: [row({ atomic: "49990000" })] }), STATUS.PAID);
});

test("the tolerance is exact at the boundary, with no floating point", () => {
  assert.equal(deriveStatus(invoice({ ...IN_USDC }), { historyRows: [row({ atomic: "49950000" })] }), STATUS.PAID);
  assert.equal(deriveStatus(invoice({ ...IN_USDC }), { historyRows: [row({ atomic: "49949999" })] }), STATUS.UNDERPAID);
});

test("an 18-decimal payment of the same coin is rescaled, not misread", () => {
  const status = deriveStatus(invoice({ ...IN_USDC }), {
    historyRows: [row({ atomic: "50000000000000000000", decimals: 18 })],
  });
  assert.equal(status, STATUS.PAID);
});

test("a different coin does not count toward the expected amount", () => {
  assert.equal(deriveStatus(invoice({ ...IN_USDC }), { historyRows: [row({ asset: "USDT" })] }), STATUS.UNDERPAID);
});

test("an overpayment is reported with its excess", () => {
  const result = settle(invoice({ ...IN_USDC }), { historyRows: [row({ atomic: "60000000" })] });
  assert.equal(result.status, STATUS.PAID);
  assert.equal(result.excessAtomic, 10000000n);
});

test("a payment after the deadline is paid, and flagged as late", () => {
  const result = settle(invoice({ expiresAt: CREATED + 30_000 }), { historyRows: [row({ timestamp: CREATED + HOUR })] });
  assert.equal(result.status, STATUS.PAID);
  assert.equal(result.late, true);
});

test("a payment sent in time is not late because its block came a little later", () => {
  const due = CREATED + 15 * 60_000;
  assert.equal(settle(invoice({ expiresAt: due }), { historyRows: [row({ timestamp: due + 60_000 })] }).late, false);
  const bitcoin = invoice({ addresses: { BITCOIN: "bc1qshop" }, expiresAt: due, rates: { BTC: 50_000 } });
  const paid = row({ networkId: "BITCOIN", address: "bc1qshop", asset: "BTC", atomic: "100000", decimals: 8 });
  assert.equal(settle(bitcoin, { historyRows: [{ ...paid, timestamp: due + HOUR }] }).late, false);
  assert.equal(settle(bitcoin, { historyRows: [{ ...paid, timestamp: due + 3 * HOUR }] }).late, true);
});

test("a second payment after the deadline is extra, and does not make the first one late", () => {
  const order = invoice({ ...IN_USDC, expiresAt: CREATED + 30_000 });
  const twice = settle(order, { historyRows: [row({ timestamp: CREATED + 10_000 }), row({ txid: "0xbb", timestamp: CREATED + HOUR })] });
  assert.equal(twice.late, false);
  assert.deepEqual([refundFor(order, twice)?.reason, refundFor(order, twice)?.atomic], ["overpaid", 50_000_000n]);
});

test("when the customer chooses the coin, the amount still has to be right", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ atomic: "10000" })] }), STATUS.UNDERPAID);
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ asset: "USDT", atomic: "49500000" })] }), STATUS.PAID);
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ asset: "USDT", atomic: "49499999" })] }), STATUS.UNDERPAID);
  const over = settle(invoice(), { historyRows: [row({ atomic: "60000000" })] });
  assert.deepEqual([over.status, over.excessAtomic], [STATUS.PAID, 10_000_000n]);
  assert.equal(settle(invoice(), { historyRows: [row({ atomic: "50200000" })] }).excessAtomic, null);
});

test("two coins that add up to the price settle it", () => {
  const rows = [row({ atomic: "20000000" }), row({ txid: "0xbb", asset: "USDT", atomic: "30000000" })];
  assert.equal(deriveStatus(invoice(), { historyRows: rows }), STATUS.PAID);
  assert.equal(deriveStatus(invoice(), { historyRows: rows.slice(0, 1) }), STATUS.UNDERPAID);
});

test("a coin that moves is judged by the price of the day it was made or of today, and doubts go to a person", () => {
  const order = invoice({ addresses: { BITCOIN: "bc1qshop" }, rates: { BTC: 50_000 } });
  const paid = (atomic: string, now?: number) => settle(order, { historyRows: [row({ networkId: "BITCOIN", address: "bc1qshop", asset: "BTC", decimals: 8, atomic })], ...(now ? { rates: { BTC: now } } : {}) });
  assert.deepEqual([paid("100000").status, paid("100000").estimated], [STATUS.PAID, true]);
  assert.equal(paid("97000").status, STATUS.PAID);
  assert.equal(paid("96999").status, STATUS.UNVERIFIED);
  assert.equal(paid("83334", 60_000).status, STATUS.PAID);
  assert.equal(paid("1000", 60_000).status, STATUS.UNVERIFIED);
  assert.deepEqual([paid("1000").receivedAtomic, paid("1000").expectedAtomic], [1000n, 100000n]);
  const { rates: _rates, ...without } = order;
  assert.equal(settle(without, { historyRows: [row({ networkId: "BITCOIN", address: "bc1qshop", asset: "BTC", decimals: 8, atomic: "100000" })] }).status, STATUS.UNVERIFIED);
});

test("a price in dollars saved with yesterday's amount of a coin is still judged in dollars", () => {
  const saved = invoice({ coin: "BTC", addresses: { BITCOIN: "bc1qshop" }, expected: { coin: "BTC", networkId: "BITCOIN", atomic: "100000", decimals: 8 } });
  const paid = row({ networkId: "BITCOIN", address: "bc1qshop", asset: "BTC", decimals: 8, atomic: "90910" });
  assert.equal(settle(saved, { historyRows: [paid], rates: { BTC: 55_000 } }).status, STATUS.PAID);
});

test("coins the request did not ask for never settle it", () => {
  const order = invoice({ addresses: { TRON: "TShop", BASE: ADDRESS } });
  assert.equal(deriveStatus(order, { historyRows: [row({ networkId: "TRON", address: "TShop", asset: "TRX", atomic: "900000000" })] }), STATUS.AWAITING);
  assert.equal(deriveStatus(invoice({ coin: "USDC" }), { historyRows: [row({ asset: "USDT" })] }), STATUS.AWAITING);
});

test("the right coin on a network the link did not offer is shown to the seller", () => {
  const other = settle(invoice({ coin: "USDC", network: "BASE" }), { historyRows: [row({ networkId: "ARBITRUM" })] });
  assert.deepEqual([other.status, other.unit?.networkId, other.receivedAtomic], [STATUS.UNVERIFIED, "ARBITRUM", 50_000_000n]);
  assert.equal(refundFor(invoice(), other), null);
});

test("a clock that runs ahead does not hide a payment to an address never used before", () => {
  const early = { historyRows: [row({ timestamp: CREATED - 20 * 60_000 })] };
  assert.equal(deriveStatus(invoice({ fresh: true }), early), STATUS.PAID);
  assert.equal(deriveStatus(invoice(), early), STATUS.AWAITING);
  assert.equal(deriveStatus(invoice({ fresh: true }), { historyRows: [row({ timestamp: CREATED - 3 * HOUR })] }), STATUS.AWAITING);
});

test("money that no movement explains asks for a look, at an address never used before", () => {
  const held = { addressBalances: { ETHEREUM: { [ADDRESS]: { funded: true } } } };
  assert.equal(deriveStatus(invoice({ fresh: true }), held), STATUS.UNVERIFIED);
  assert.equal(deriveStatus(invoice(), held), STATUS.AWAITING);
});

test("a paid request stays paid when its payment is no longer read", () => {
  const order = invoice({ ...IN_USDC, expiresAt: CREATED + 2 * HOUR });
  const kept = rememberPaid(order, settle(order, { historyRows: [row({ atomic: "60000000", counterparty: "0xabc" })] }), CREATED + HOUR);
  const later = settle(kept, { now: CREATED + 900 * HOUR });
  assert.deepEqual([later.status, later.receivedAtomic, later.excessAtomic, later.senders], [STATUS.PAID, 60_000_000n, 10_000_000n, ["0xabc"]]);
  assert.equal(settle(order, { now: CREATED + 900 * HOUR }).status, STATUS.EXPIRED);
  assert.deepEqual(normaliseStoredInvoice(JSON.parse(JSON.stringify(kept))), kept);
  assert.equal(rememberPaid(order, settle(order), CREATED), order);
  const more = rememberPaid(kept, settle(kept, { historyRows: [row({ atomic: "70000000" })] }), CREATED + 5 * HOUR);
  assert.deepEqual([more.paid?.received, more.paid?.at], ["70000000", CREATED + HOUR]);
  assert.equal(rememberPaid(kept, settle(kept, { historyRows: [row()] }), CREATED + 5 * HOUR), kept);
});

test("addresses are read for a week after they are paid, a month after they expire and three with no deadline", () => {
  const day = 24 * HOUR;
  const paid = rememberPaid(invoice(), settle(invoice(), { historyRows: [row()] }), CREATED + day);
  assert.deepEqual([worthReading(paid, CREATED + 7 * day), worthReading(paid, CREATED + 9 * day)], [true, false]);
  assert.deepEqual([worthReading(invoice({ expiresAt: CREATED + HOUR }), CREATED + 29 * day), worthReading(invoice({ expiresAt: CREATED + HOUR }), CREATED + 31 * day)], [true, false]);
  assert.deepEqual([worthReading(invoice(), CREATED + 89 * day), worthReading(invoice(), CREATED + 91 * day)], [true, false]);
});

test("rounding up a quote is not an overpayment; a real excess is", () => {
  assert.equal(isExcess(50_050_000n, 50_000_000n), false);
  assert.equal(isExcess(50_050_001n, 50_000_000n), true);
  assert.equal(isEnough(49_950_000n, 50_000_000n), true);
});

test("the senders of a payment are listed once each", () => {
  const result = settle(invoice({ ...IN_USDC }), {
    historyRows: [row({ atomic: "20000000", counterparty: "0xabc" }), row({ txid: "0xbb", atomic: "30000000", counterparty: "0xabc" })],
  });
  assert.deepEqual(result.senders, ["0xabc"]);
});

test("a refund is the excess when overpaid, everything when short or late, nothing when exact", () => {
  const over = invoice({ ...IN_USDC });
  assert.deepEqual(refundFor(over, settle(over, { historyRows: [row({ atomic: "60000000" })] }))?.atomic, 10_000_000n);
  assert.equal(refundFor(over, settle(over, { historyRows: [row({ atomic: "60000000" })] }))?.reason, "overpaid");
  const short = refundFor(over, settle(over, { historyRows: [row({ atomic: "20000000" })] }));
  assert.equal(short?.reason, "underpaid");
  assert.equal(short?.atomic, 20_000_000n);
  const lateInvoice = invoice({ ...IN_USDC, expiresAt: CREATED + 30_000 });
  const late = refundFor(lateInvoice, settle(lateInvoice, { historyRows: [row({ atomic: "50000000", timestamp: CREATED + HOUR })] }));
  assert.equal(late?.reason, "late");
  assert.equal(late?.atomic, 50_000_000n);
  assert.equal(refundFor(over, settle(over, { historyRows: [row({ atomic: "50000000" })] })), null);
  assert.equal(refundFor(invoice(), settle(invoice(), { historyRows: [row()] })), null);
});

test("a balance on a rail with no history reads as unverified, not paid", () => {
  const status = deriveStatus(invoice(), {
    addressBalances: { ETHEREUM: { [ADDRESS]: { funded: true } } },
    unreadableRails: ["ETHEREUM"],
  });
  assert.equal(status, STATUS.UNVERIFIED);
});

test("a stale balance on a working rail never settles a new invoice", () => {
  const status = deriveStatus(invoice(), {
    addressBalances: { ETHEREUM: { [ADDRESS]: { funded: true } } },
    historyRows: [row({ timestamp: CREATED - 86_400_000 })],
  });
  assert.equal(status, STATUS.AWAITING);
});

test("an unpaid invoice past its deadline reads as expired", () => {
  assert.equal(deriveStatus(invoice({ expiresAt: CREATED + 1000 }), { now: CREATED + 2000 }), STATUS.EXPIRED);
});

test("a paid invoice does not become expired once the clock passes", () => {
  assert.equal(deriveStatus(invoice({ expiresAt: CREATED + 1000 }), { historyRows: [row()], now: CREATED + 999_999 }), STATUS.PAID);
});

test("an internal move to the invoice address still counts as received", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ direction: "internal" })] }), STATUS.PAID);
});

test("an outgoing transfer never settles an invoice", () => {
  assert.equal(deriveStatus(invoice(), { historyRows: [row({ direction: "out" })] }), STATUS.AWAITING);
});

test("only awaiting and detected invoices are worth polling", () => {
  assert.equal(isOpen(STATUS.AWAITING), true);
  assert.equal(isOpen(STATUS.DETECTED), true);
  assert.equal(isOpen(STATUS.PAID), false);
  assert.equal(isOpen(STATUS.EXPIRED), false);
  assert.equal(isOpen(STATUS.UNDERPAID), false);
});

test("an invoice built from a link keeps an amount of a coin exactly, and prices only for dollars", () => {
  const link = { label: "Shop", addresses: { ETHEREUM: ADDRESS }, index: 4, chainEnv: "testnet" } as const;
  const inCoin = invoiceFromPayload(createPayload({ ...link, amountCoin: "50", coin: "USDC" }), { rates: { USDC: 1 }, now: CREATED });
  assert.deepEqual([inCoin.expected, inCoin.rates, inCoin.createdAt], [USDC_50, undefined, CREATED]);
  const inDollars = invoiceFromPayload(createPayload({ ...link, amountUsd: 50 }), { rates: { ETH: 2500 }, fresh: true, now: CREATED });
  assert.deepEqual([inDollars.expected, inDollars.rates, inDollars.fresh], [null, { ETH: 2500 }, true]);
});

test("reissuing an order replaces the earlier entry instead of duplicating it", () => {
  const list = upsertInvoice(upsertInvoice([], invoice()), invoice({ label: "Corrected" }));
  assert.equal(list.length, 1);
  assert.equal(list[0]?.label, "Corrected");
});

test("settled invoices can be cleared while open ones stay", () => {
  const list = [invoice({ order: "A" }), invoice({ order: "B" })];
  const kept = removeSettled(list, new Map([["A", STATUS.PAID], ["B", STATUS.AWAITING]]));
  assert.deepEqual(kept.map((entry) => entry.order), ["B"]);
});

test("every remembered invoice index is scanned, however far past the gap", () => {
  assert.deepEqual(invoiceIndices([invoice({ index: 300 }), invoice({ order: "X", index: 300 }), invoice({ order: "Y", index: 2 })]), [300, 2]);
});

test("a corrupt stored entry is dropped, not half-loaded", () => {
  assert.equal(normaliseStoredInvoice(null), null);
  assert.equal(normaliseStoredInvoice({ order: 5 }), null);
});

test("a card payment is complete when the provider took its own fee out of it, and not when the buyer paid less", () => {
  // What a provider delivered for each card total, seen on its page on 2026-12-24.
  for (const [charge, delivered] of [["12.00", "10.73"], ["30.00", "28.46"], ["30.00", "27.10"], ["100.00", "96.53"], ["100.00", "93.21"], ["500.00", "470.99"]] as const) {
    assert.ok(toAtomic(delivered, 6) >= cardFloor(charge), charge);
  }
  for (const [charge, less] of [["100.00", "90.00"], ["100.00", "50.00"], ["12.00", "8.00"], ["500.00", "450.00"], ["3.00", "1.40"]] as const) {
    assert.ok(toAtomic(less, 6) < cardFloor(charge), charge);
  }
});

test("a card payout minus the service fee counts as paid, on Polygon only", () => {
  const link = createPayload({ amountUsd: 25, label: "Shop", addresses: { BASE: ADDRESS, POLYGON: ADDRESS }, index: 7, chainEnv: "mainnet", coin: "USDC", network: "BASE", card: "m" });
  const made = invoiceFromPayload(link, { now: CREATED, cardReceives: "23.50" });
  const row = (networkId: string, atomic: string): HistoryRow => ({ txid: "t", direction: "in", asset: "USDC", atomic, decimals: 6, address: ADDRESS, counterparty: "0xsplit", confirmed: true, timestamp: CREATED + 1000, networkId });
  assert.equal(settle(made, { historyRows: [row("POLYGON", "23500000")] }).status, STATUS.PAID);
  assert.equal(settle(made, { historyRows: [row("POLYGON", "19000000")] }).status, STATUS.UNDERPAID);
  assert.equal(settle(made, { historyRows: [row("BASE", "23500000")] }).status, STATUS.UNDERPAID);
  const { cardFloor: _floor, ...without } = made;
  assert.equal(settle({ ...without, network: null }, { historyRows: [row("POLYGON", "23500000")] }).status, STATUS.UNDERPAID);
  const paid = settle({ ...made, coin: null, network: null }, { historyRows: [row("POLYGON", "23500000")] });
  assert.deepEqual([paid.status, paid.receivedAtomic, refundFor(made, paid)], [STATUS.PAID, 23_500_000n, null]);
  assert.equal(normaliseStoredInvoice(JSON.parse(JSON.stringify(made)))?.cardFloor, "20000000");
});
