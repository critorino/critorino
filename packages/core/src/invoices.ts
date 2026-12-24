import { convertRoundingUp, toAtomic } from "./amounts.ts";
import { rescaleAtomic, rowAtomic, type HistoryRow } from "./history-types.ts";
import { COIN_RAILS, TOKEN_DECIMALS, type CoinId, type NetworkId, type PaymentPayload } from "./paylink.ts";

export const MAX_INVOICES = 500;

export const STATUS = Object.freeze({
  AWAITING: "awaiting",
  DETECTED: "detected",
  PAID: "paid",
  UNDERPAID: "underpaid",
  EXPIRED: "expired",
  UNVERIFIED: "unverified",
} as const);

export type InvoiceStatus = (typeof STATUS)[keyof typeof STATUS];

export interface ExpectedAmount {
  coin: string;
  networkId: string;
  atomic: string;
  decimals: number;
}

/** What was found when it was paid. It is kept, because the payment gets too old to be in what is read each time. */
export interface PaidRecord {
  at: number;
  unit: Unit | null;
  received: string | null;
  expected: string | null;
  excess: string | null;
  estimated: boolean;
  late: boolean;
  senders: string[];
}

export interface Invoice {
  order: string;
  label: string;
  amountUsd: number | null;
  amountCoin: string | null;
  index: number;
  chainEnv: string;
  addresses: Record<string, string>;
  coin: string | null;
  network: string | null;
  expiresAt: number | null;
  createdAt: number;
  url: string | null;
  /** Only when the request is for an amount of a coin. In dollars, each coin is worth what its price says. */
  expected: ExpectedAmount | null;
  /** Dollar prices when it was made. */
  rates?: Record<string, number>;
  /** Its addresses had never received anything, so whatever arrives there is for it. */
  fresh?: boolean;
  paid?: PaidRecord;
  cardFloor?: string | null;
  /** The Solana Pay reference of its link. */
  reference?: string;
}

export interface StatusSources {
  addressBalances?: Record<string, Record<string, { funded?: boolean } | undefined> | undefined>;
  historyRows?: HistoryRow[];
  unreadableRails?: string[];
  /** Dollar prices now. */
  rates?: Readonly<Record<string, number>>;
  now?: number;
}

export interface Unit {
  coin: string;
  networkId: string;
  decimals: number;
}

export interface Settlement {
  status: InvoiceStatus;
  /** The coin and network the three amounts are in. */
  unit: Unit | null;
  receivedAtomic: bigint | null;
  expectedAtomic: bigint | null;
  excessAtomic: bigint | null;
  /** The request is in dollars and this coin moves, so what was expected is an estimate. */
  estimated: boolean;
  late: boolean;
  senders: string[];
}

export type RefundReason = "overpaid" | "underpaid" | "late";

export interface Refund {
  reason: RefundReason;
  atomic: bigint;
  decimals: number;
  coin: string;
  networkId: string;
  senders: string[];
}

const TOLERANCE_NUMERATOR = 999n;
const TOLERANCE_DENOMINATOR = 1000n;
const EXCESS_NUMERATOR = 1001n;

/** Coins worth a dollar. The checkout still asks for a little more or less of them, by the price of the moment. */
const DOLLAR_COINS: ReadonlySet<string> = new Set(["USDC", "USDT"]);
const WHOLE = 1_000_000n;
const DOLLAR_COIN_SHARE = 990_000n;
/** The customer's price is from the minute they opened the link, and this page only knows two others. */
const MOVING_COIN_SHARE = 970_000n;
/** Block times can be behind the real time, and so can the clock of the seller's computer be ahead. */
const FRESH_SLACK_MS = 2 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** A payment sent in time is dated by the block it entered, which on Bitcoin can be much later. */
const LATE_AFTER_MS = 5 * 60 * 1000;
const LATE_AFTER_ON_BITCOIN_MS = 2 * 60 * 60 * 1000;

export function isEnough(received: bigint, expected: bigint): boolean {
  return received * TOLERANCE_DENOMINATOR >= expected * TOLERANCE_NUMERATOR;
}

export function isExcess(received: bigint, expected: bigint): boolean {
  return received * TOLERANCE_DENOMINATOR > expected * EXCESS_NUMERATOR;
}

export const CARD_PAYOUT = Object.freeze({ networkId: "POLYGON", coin: "USDC" });
/** Some card providers take their fee out of the payment instead of adding it. Seen on 2026-12-24: 3.5% to 6.8% of $100, and $2.90 of $30. */
const PROVIDER_KEEPS_BPS = 900n;
const PROVIDER_KEEPS_AT_LEAST = 3_500_000n;

/** The least that completes a card payment of this many dollars. */
export function cardFloor(dollars: string): bigint {
  const whole = toAtomic(dollars, decimalsFor(CARD_PAYOUT.coin));
  const share = (whole * PROVIDER_KEEPS_BPS) / 10_000n;
  const kept = share > PROVIDER_KEEPS_AT_LEAST ? share : PROVIDER_KEEPS_AT_LEAST;
  return kept * 2n < whole ? whole - kept : whole / 2n;
}

function decimalsFor(coin: string): number {
  return TOKEN_DECIMALS[coin] ?? 18;
}

export function invoiceFromPayload(
  payload: PaymentPayload,
  { url = null, rates = null, fresh = false, cardReceives = null, now = Date.now() }: { url?: string | null; rates?: Readonly<Record<string, number>> | null; fresh?: boolean; cardReceives?: string | null; now?: number } = {},
): Invoice {
  return {
    order: payload.o,
    label: payload.l,
    amountUsd: payload.a,
    amountCoin: payload.q ?? null,
    index: payload.i,
    chainEnv: payload.c,
    addresses: { ...payload.r },
    coin: payload.k ?? null,
    network: payload.n ?? null,
    expiresAt: payload.e,
    createdAt: now,
    url,
    expected: payload.q !== undefined && payload.k
      ? {
        coin: payload.k,
        networkId: payload.n ?? Object.keys(payload.r)[0] ?? "",
        atomic: toAtomic(payload.q, decimalsFor(payload.k)).toString(),
        decimals: decimalsFor(payload.k),
      }
      : null,
    ...(rates && payload.q === undefined ? { rates: { ...rates } } : {}),
    ...(fresh ? { fresh } : {}),
    ...(cardReceives ? { cardFloor: cardFloor(cardReceives).toString() } : {}),
    ...(payload.f ? { reference: payload.f } : {}),
  };
}

export function upsertInvoice(list: Invoice[], invoice: Invoice): Invoice[] {
  return [invoice, ...list.filter((entry) => entry.order !== invoice.order)].slice(0, MAX_INVOICES);
}

export function removeInvoice(list: Invoice[], order: string): Invoice[] {
  return list.filter((entry) => entry.order !== order);
}

export function removeSettled(list: Invoice[], statuses: Map<string, InvoiceStatus>): Invoice[] {
  return list.filter((entry) => {
    const status = statuses.get(entry.order);
    return status !== STATUS.PAID && status !== STATUS.EXPIRED;
  });
}

export function invoiceIndices(list: Invoice[]): number[] {
  return [...new Set(list.map((entry) => entry.index).filter((index) => Number.isSafeInteger(index)))];
}

const isAmount = (value: unknown): value is string | null => value === null || (typeof value === "string" && /^\d+$/.test(value));

function readRates(raw: unknown): Record<string, number> | null {
  if (!raw || typeof raw !== "object") return null;
  const rates = Object.entries(raw).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1]) && entry[1] > 0);
  return rates.length ? Object.fromEntries(rates) : null;
}

function readPaid(raw: unknown): PaidRecord | null {
  const paid = raw as Partial<PaidRecord> | null;
  if (!paid || typeof paid !== "object" || typeof paid.at !== "number" || !isAmount(paid.received) || !isAmount(paid.expected) || !isAmount(paid.excess)) return null;
  const unit = paid.unit && typeof paid.unit.coin === "string" && typeof paid.unit.networkId === "string" && typeof paid.unit.decimals === "number" ? paid.unit : null;
  return { at: paid.at, unit, received: paid.received, expected: paid.expected, excess: paid.excess, estimated: paid.estimated === true, late: paid.late === true, senders: Array.isArray(paid.senders) ? paid.senders.filter((sender) => typeof sender === "string") : [] };
}

export function normaliseStoredInvoice(raw: unknown): Invoice | null {
  if (!raw || typeof raw !== "object") return null;
  const entry = raw as Record<string, unknown>;
  if (typeof entry["order"] !== "string" || typeof entry["createdAt"] !== "number") return null;
  if (!entry["addresses"] || typeof entry["addresses"] !== "object") return null;
  let expected: ExpectedAmount | null = null;
  const stored = entry["expected"] as Record<string, unknown> | null | undefined;
  if (stored && typeof stored["coin"] === "string" && typeof stored["networkId"] === "string") {
    if (typeof stored["atomic"] === "string" && typeof stored["decimals"] === "number") {
      expected = { coin: stored["coin"], networkId: stored["networkId"], atomic: stored["atomic"], decimals: stored["decimals"] };
    }
  }
  return {
    order: entry["order"],
    label: typeof entry["label"] === "string" ? entry["label"] : "",
    amountUsd: typeof entry["amountUsd"] === "number" ? entry["amountUsd"] : null,
    amountCoin: typeof entry["amountCoin"] === "string" ? entry["amountCoin"] : null,
    index: typeof entry["index"] === "number" ? entry["index"] : 0,
    chainEnv: typeof entry["chainEnv"] === "string" ? entry["chainEnv"] : "mainnet",
    addresses: entry["addresses"] as Record<string, string>,
    coin: typeof entry["coin"] === "string" ? entry["coin"] : null,
    network: typeof entry["network"] === "string" ? entry["network"] : null,
    expiresAt: typeof entry["expiresAt"] === "number" ? entry["expiresAt"] : null,
    createdAt: entry["createdAt"],
    url: typeof entry["url"] === "string" ? entry["url"] : null,
    expected,
    ...(readRates(entry["rates"]) ? { rates: readRates(entry["rates"]) ?? {} } : {}),
    ...(entry["fresh"] === true ? { fresh: true } : {}),
    ...(readPaid(entry["paid"]) ? { paid: readPaid(entry["paid"])! } : {}),
    ...(typeof entry["cardFloor"] === "string" && /^\d+$/.test(entry["cardFloor"]) ? { cardFloor: entry["cardFloor"] } : {}),
    ...(typeof entry["reference"] === "string" ? { reference: entry["reference"] } : {}),
  };
}

function railsOf(invoice: Invoice): string[] {
  if (!invoice.network) return Object.keys(invoice.addresses);
  return invoice.cardFloor ? [...new Set([invoice.network, CARD_PAYOUT.networkId])] : [invoice.network];
}

function paidByCard(invoice: Invoice, inbound: HistoryRow[]): bigint | null {
  if (!invoice.cardFloor) return null;
  const decimals = decimalsFor(CARD_PAYOUT.coin);
  const received = inbound
    .filter((row) => row.networkId === CARD_PAYOUT.networkId && row.asset === CARD_PAYOUT.coin)
    .reduce((sum, row) => sum + rescaleAtomic(rowAtomic(row), row.decimals, decimals), 0n);
  return received >= BigInt(invoice.cardFloor) ? received : null;
}

function inboundRows(invoice: Invoice, rows: HistoryRow[]): HistoryRow[] {
  const mine = new Set(Object.values(invoice.addresses).map((address) => address.toLowerCase()));
  const since = invoice.createdAt - (invoice.fresh ? FRESH_SLACK_MS : 0);
  return rows.filter((row) =>
    (row.direction === "in" || row.direction === "internal")
    && mine.has(row.address.toLowerCase())
    && (row.timestamp === null ? !row.confirmed : row.timestamp >= since));
}

const accepted = (invoice: Invoice, row: HistoryRow): boolean => Object.hasOwn(COIN_RAILS, row.asset) && (!invoice.coin || invoice.coin === row.asset);

/** Whether the request could be paid with this coin on this network. */
const offered = (invoice: Invoice, row: HistoryRow): boolean =>
  accepted(invoice, row) && COIN_RAILS[row.asset as CoinId].includes(row.networkId as NetworkId) && railsOf(invoice).includes(row.networkId);

/** How much of a coin the dollars asked for were. Of the prices known, the one that asks for less: the customer's was another. */
function worth(invoice: Invoice, coin: string, rates: Readonly<Record<string, number>>): bigint | null {
  const [cents, decimals] = [toAtomic(invoice.amountUsd ?? 0, 2), decimalsFor(coin)];
  if (DOLLAR_COINS.has(coin)) return rescaleAtomic(cents, 2, decimals);
  const amounts = [invoice.rates?.[coin], rates[coin]].filter((rate): rate is number => rate !== undefined && rate > 0).map((rate) => convertRoundingUp(cents, 2, rate, decimals));
  return amounts.length ? amounts.reduce((least, amount) => (amount < least ? amount : least)) : null;
}

type Verdict = Pick<Settlement, "status" | "unit" | "receivedAtomic" | "expectedAtomic" | "excessAtomic" | "estimated">;

function byCoin(rows: HistoryRow[]): [string, HistoryRow[]][] {
  const coins = new Map<string, HistoryRow[]>();
  for (const row of rows) coins.set(row.asset, [...(coins.get(row.asset) ?? []), row]);
  return [...coins];
}

/** The amounts of one coin, from every network it came by. */
function add(rows: HistoryRow[], coin: string): { unit: Unit; received: bigint } {
  const unit: Unit = { coin, networkId: rows[0]?.networkId ?? "", decimals: decimalsFor(coin) };
  return { unit, received: rows.reduce((sum, row) => sum + rescaleAtomic(rowAtomic(row), row.decimals, unit.decimals), 0n) };
}

function againstCoin(target: ExpectedAmount, inbound: HistoryRow[]): Verdict {
  const { unit, received } = add(inbound.filter((row) => row.asset === target.coin), target.coin);
  const expected = rescaleAtomic(BigInt(target.atomic), target.decimals, unit.decimals);
  return {
    status: isEnough(received, expected) ? STATUS.PAID : STATUS.UNDERPAID,
    unit: { ...unit, networkId: unit.networkId || target.networkId },
    receivedAtomic: received,
    expectedAtomic: expected,
    excessAtomic: isExcess(received, expected) ? received - expected : null,
    estimated: false,
  };
}

/** Adds up what every coin that came is worth. Money that falls short in a coin that moves is for a person to judge. */
function againstDollars(invoice: Invoice, inbound: HistoryRow[], rates: Readonly<Record<string, number>>): Verdict {
  const coins = byCoin(inbound).map(([coin, rows]) => {
    const expected = worth(invoice, coin, rates);
    const sum = add(rows, coin);
    return { ...sum, expected, share: expected ? (sum.received * WHOLE) / expected : 0n };
  }).sort((left, right) => (left.share > right.share ? -1 : 1));
  const main = coins[0]!;
  const estimated = coins.some(({ unit }) => !DOLLAR_COINS.has(unit.coin));
  const share = coins.reduce((sum, coin) => sum + coin.share, 0n);
  const enough = share >= (estimated ? MOVING_COIN_SHARE : DOLLAR_COIN_SHARE);
  const excess = !estimated && coins.length === 1 && main.expected !== null && share > 2n * WHOLE - DOLLAR_COIN_SHARE ? main.received - main.expected : null;
  return {
    status: enough ? STATUS.PAID : estimated ? STATUS.UNVERIFIED : STATUS.UNDERPAID,
    unit: main.unit,
    receivedAtomic: main.received,
    expectedAtomic: main.expected,
    excessAtomic: excess,
    estimated,
  };
}

const NOTHING: Settlement = { status: STATUS.AWAITING, unit: null, receivedAtomic: null, expectedAtomic: null, excessAtomic: null, estimated: false, late: false, senders: [] };

function judge(invoice: Invoice, inbound: HistoryRow[], rates: Readonly<Record<string, number>>): Verdict {
  // A price in dollars is compared in dollars, also for requests saved with the amount of a coin at the price of that day.
  const target = invoice.amountUsd === null ? invoice.expected : null;
  if (!inbound.length || (!target && invoice.amountUsd === null)) return { ...NOTHING, status: STATUS.UNVERIFIED };
  const verdict = target ? againstCoin(target, inbound) : againstDollars(invoice, inbound, rates);
  const card = verdict.status === STATUS.PAID ? null : paidByCard(invoice, inbound);
  return card === null ? verdict : { ...NOTHING, status: STATUS.PAID, unit: { ...CARD_PAYOUT, decimals: decimalsFor(CARD_PAYOUT.coin) }, receivedAtomic: card };
}

const inTime = (invoice: Invoice, row: HistoryRow): boolean =>
  invoice.expiresAt === null || row.timestamp === null || row.timestamp <= invoice.expiresAt + (row.networkId === "BITCOIN" ? LATE_AFTER_ON_BITCOIN_MS : LATE_AFTER_MS);

function readNow(invoice: Invoice, { addressBalances = {}, historyRows = [], unreadableRails = [], rates = {}, now = Date.now() }: StatusSources): Settlement {
  const arrived = inboundRows(invoice, historyRows);
  // An amount of one coin is not covered by another, and the seller should see that something else came.
  const inbound = arrived.filter((row) => (invoice.amountUsd === null ? railsOf(invoice).includes(row.networkId) : offered(invoice, row)));
  const senders = (rows: HistoryRow[]): string[] => [...new Set(rows.filter((row) => row.direction === "in").map((row) => row.counterparty).filter((value): value is string => Boolean(value)))];

  if (inbound.some((row) => !row.confirmed)) return { ...NOTHING, status: STATUS.DETECTED };
  if (inbound.length) {
    const early = inbound.filter((row) => inTime(invoice, row));
    // What came in time decides. A second payment after the deadline is only extra.
    const late = early.length < inbound.length && judge(invoice, early, rates).status !== STATUS.PAID;
    return { ...judge(invoice, inbound, rates), late, senders: senders(inbound) };
  }

  // The right coin at the right address, on a network or in a way the link did not offer: the seller has it, and decides.
  const elsewhere = arrived.filter((row) => row.confirmed && accepted(invoice, row));
  const other = byCoin(elsewhere)[0];
  if (other) {
    const { unit, received } = add(other[1], other[0]);
    return { ...NOTHING, status: STATUS.UNVERIFIED, unit, receivedAtomic: received, senders: senders(elsewhere) };
  }

  const holds = (rail: string): boolean => addressBalances[rail]?.[invoice.addresses[rail] ?? ""]?.funded === true;
  // Money is there and no movement explains it. An address that was never used before owes it to this request.
  if (railsOf(invoice).some((rail) => holds(rail) && (invoice.fresh || unreadableRails.includes(rail)))) return { ...NOTHING, status: STATUS.UNVERIFIED };
  return { ...NOTHING, status: invoice.expiresAt != null && now >= invoice.expiresAt ? STATUS.EXPIRED : STATUS.AWAITING };
}

const amount = (value: string | null): bigint | null => (value === null ? null : BigInt(value));

export function settle(invoice: Invoice, sources: StatusSources = {}): Settlement {
  const read = readNow(invoice, sources);
  const { paid } = invoice;
  if (!paid || read.status === STATUS.PAID) return read;
  return { status: STATUS.PAID, unit: paid.unit, receivedAtomic: amount(paid.received), expectedAtomic: amount(paid.expected), excessAtomic: amount(paid.excess), estimated: paid.estimated, late: paid.late, senders: paid.senders };
}

/** Writes down that it is paid, with the most that was ever seen for it. */
export function rememberPaid(invoice: Invoice, settlement: Settlement, now: number): Invoice {
  if (settlement.status !== STATUS.PAID) return invoice;
  const before = invoice.paid;
  if (before && (settlement.receivedAtomic === null || (amount(before.received) ?? 0n) >= settlement.receivedAtomic)) return invoice;
  const { unit, receivedAtomic, expectedAtomic, excessAtomic, estimated, late, senders } = settlement;
  const written = (value: bigint | null): string | null => value?.toString() ?? null;
  return { ...invoice, paid: { at: before?.at ?? now, unit, received: written(receivedAtomic), expected: written(expectedAtomic), excess: written(excessAtomic), estimated, late, senders } };
}

/** Whether its addresses are still worth reading: a week after it was paid, a month after it expired, three with no deadline. */
export function worthReading(invoice: Invoice, now: number): boolean {
  if (invoice.paid) return now - invoice.paid.at < 7 * DAY_MS;
  return now < (invoice.expiresAt === null ? invoice.createdAt + 90 * DAY_MS : invoice.expiresAt + 30 * DAY_MS);
}

export function refundFor(invoice: Invoice, { status, unit, receivedAtomic, excessAtomic, late, senders }: Settlement): Refund | null {
  if (!unit || !receivedAtomic || (status !== STATUS.PAID && status !== STATUS.UNDERPAID)) return null;
  const base = { decimals: unit.decimals, coin: unit.coin, networkId: unit.networkId || invoice.network || "", senders };
  if (late) return { ...base, reason: "late", atomic: receivedAtomic };
  if (status === STATUS.UNDERPAID) return { ...base, reason: "underpaid", atomic: receivedAtomic };
  return excessAtomic === null ? null : { ...base, reason: "overpaid", atomic: excessAtomic };
}

export function isOpen(status: InvoiceStatus): boolean {
  return status === STATUS.AWAITING || status === STATUS.DETECTED;
}
