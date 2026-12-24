import { AmountError, convertRoundingUp, formatAtomic, parseDecimal, toAtomic } from "./amounts.ts";
import { tidyText } from "./text.ts";
import { base58Encode, isBase58Key } from "./base58.ts";

export const PAYLINK_VERSION = 1;
export const PAYLINK_VERSION_RICH = 2;

export type CoinId = "BTC" | "ETH" | "BNB" | "SOL" | "USDC" | "USDT" | "XMR";
export type NetworkId = "BITCOIN" | "ETHEREUM" | "BASE" | "ARBITRUM" | "POLYGON" | "TRON" | "BNB" | "SOLANA" | "MONERO";
export type ChainEnv = "mainnet" | "testnet";
export type AddressMap = Partial<Record<NetworkId, string>>;

export type ItemTuple = [name: string, quantity: number, unit: string];

export interface LineItem {
  name: string;
  quantity: number;
  unit: string;
}

export interface Adjustments {
  s?: string;
  t?: string;
  d?: string;
}

/** For each coin, how much of it settles a price in dollars and on which networks. Set by a service that fixed them and watches for exactly those. */
export type FixedAmounts = Partial<Record<CoinId, [amount: string, ...rails: NetworkId[]]>>;

export interface PaymentPayload {
  v: typeof PAYLINK_VERSION | typeof PAYLINK_VERSION_RICH;
  o: string;
  l: string;
  a: number | null;
  q?: string;
  e: number | null;
  c: ChainEnv;
  i: number;
  r: AddressMap;
  k?: CoinId;
  n?: NetworkId;
  u?: string;
  g?: string;
  m?: string;
  t?: string;
  d?: string;
  p?: string;
  s?: ItemTuple[];
  x?: Adjustments;
  f?: string;
  w?: CardFeePayer;
  y?: 0;
  z?: FixedAmounts;
  /** A seller's own look, by reference (`brand.ts`). */
  b?: string;
}

export type CardFeePayer = "m" | "c";

export interface CreatePayloadOptions {
  amountUsd?: string | number | null;
  amountCoin?: string | null;
  label: string;
  addresses: AddressMap;
  index: number;
  chainEnv: ChainEnv;
  expiresAt?: number | null;
  orderNumber?: string;
  coin?: CoinId | null;
  network?: NetworkId | null;
  returnUrl?: string | null;
  language?: string | null;
  localAmount?: string | null;
  title?: string | null;
  note?: string | null;
  imageUrl?: string | null;
  items?: readonly LineItem[] | null;
  shipping?: string | null;
  tax?: string | null;
  discount?: string | null;
  reference?: string | null;
  card?: CardFeePayer | null;
  conversions?: boolean;
  fixed?: FixedAmounts | null;
}

export class PaylinkError extends Error {
  override name = "PaylinkError";
}

const ORDER_ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";
const ORDER_GROUPS = 2;
const ORDER_GROUP_SIZE = 4;
const ORDER_REFERENCE = /^[A-Z0-9][A-Z0-9-]{0,39}$/i;
const LANGUAGE_TAG = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;
const LABEL_MAX = 80;
const BRAND_MAX = 60;
const LOCAL_AMOUNT_MAX = 40;
const ADDRESS_MAX = 128;
const TITLE_MAX = 120;
const NOTE_MAX = 500;
const IMAGE_MAX = 500;
const ITEM_NAME_MAX = 80;
const ITEMS_MAX = 25;
const QUANTITY_MAX = 100_000;

export const COIN_RAILS: Readonly<Record<CoinId, readonly NetworkId[]>> = Object.freeze({
  BTC: ["BITCOIN"],
  ETH: ["ETHEREUM"],
  BNB: ["BNB"],
  SOL: ["SOLANA"],
  USDC: ["ETHEREUM", "BASE", "ARBITRUM", "POLYGON", "BNB", "SOLANA"],
  USDT: ["ETHEREUM", "TRON", "BNB", "SOLANA"],
  XMR: ["MONERO"],
});

export const COIN_NAMES: Readonly<Record<CoinId, string>> = Object.freeze({
  BTC: "Bitcoin", ETH: "Ether", BNB: "BNB", SOL: "Solana", USDC: "USD Coin", USDT: "Tether", XMR: "Monero",
});

export function coinLabel(coin: CoinId): string {
  return coin === COIN_NAMES[coin] ? coin : `${COIN_NAMES[coin]} (${coin})`;
}

export const QUOTE_PRECISION: Readonly<Record<string, number>> = Object.freeze({
  BTC: 8, ETH: 6, BNB: 6, SOL: 6, USDC: 2, USDT: 2, TRX: 2, XMR: 6,
});

export const TOKEN_DECIMALS: Readonly<Record<string, number>> = Object.freeze({
  BTC: 8, ETH: 18, BNB: 18, SOL: 9, USDC: 6, USDT: 6, TRX: 6, XMR: 12,
});

const NETWORKS: readonly NetworkId[] = ["BITCOIN", "ETHEREUM", "BASE", "ARBITRUM", "POLYGON", "TRON", "BNB", "SOLANA", "MONERO"];
const VOLATILE_COINS: ReadonlySet<string> = new Set(["BTC", "ETH", "BNB", "SOL", "XMR"]);
const USD_DECIMALS = 2;

function isCoin(value: unknown): value is CoinId {
  return typeof value === "string" && Object.hasOwn(COIN_RAILS, value);
}

function isNetwork(value: unknown): value is NetworkId {
  return typeof value === "string" && (NETWORKS as readonly string[]).includes(value);
}

export function isOrderReference(value: string): boolean {
  return ORDER_REFERENCE.test(value);
}

export function generateReference(): string {
  return base58Encode(crypto.getRandomValues(new Uint8Array(32)));
}

function readReference(value: unknown, addresses: AddressMap): string | null {
  if (value == null) return null;
  if (!addresses.SOLANA) throw new PaylinkError("A Solana reference needs a Solana address.");
  if (typeof value !== "string" || !isBase58Key(value)) throw new PaylinkError("The Solana reference is malformed.");
  return value;
}

export function generateOrderNumber(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(ORDER_GROUPS * ORDER_GROUP_SIZE));
  const groups: string[] = [];
  for (let group = 0; group < ORDER_GROUPS; group += 1) {
    let text = "";
    for (let position = 0; position < ORDER_GROUP_SIZE; position += 1) {
      const byte = bytes[group * ORDER_GROUP_SIZE + position] ?? 0;
      text += ORDER_ALPHABET[byte % ORDER_ALPHABET.length];
    }
    groups.push(text);
  }
  return `CRT-${groups.join("-")}`;
}

function toBase64Url(text: string): string {
  let binary = "";
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text: string): string {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((text.length + 3) % 4);
  const binary = atob(padded);
  const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
}

function priceAtomic(amount: string | number, decimals: number, tooPrecise: string): bigint {
  let atomic = 0n;
  try {
    if (String(amount).trim()) atomic = toAtomic(amount, decimals);
  } catch (error) {
    throw new PaylinkError(error instanceof AmountError && /precision/.test(error.message) ? tooPrecise : "Write the amount as a plain number, like 25 or 1250.50.");
  }
  if (atomic <= 0n) throw new PaylinkError("Enter an amount greater than zero.");
  return atomic;
}

const usdCents = (amountUsd: string | number): bigint => priceAtomic(amountUsd, USD_DECIMALS, "Amounts in dollars can have at most two decimals.");

export function payloadCents(payload: Pick<PaymentPayload, "a">): bigint {
  if (payload.a === null) throw new PaylinkError("This request is priced in a coin, not in dollars.");
  return usdCents(payload.a);
}

export function cardAmount(payload: Pick<PaymentPayload, "a" | "q">): string {
  const cents = payload.q === undefined ? payloadCents(payload) : convertRoundingUp(toAtomic(payload.q, TOKEN_DECIMALS["USDC"] ?? 6), TOKEN_DECIMALS["USDC"] ?? 6, "1", USD_DECIMALS);
  return formatAtomic(cents, USD_DECIMALS);
}

export function requestCurrency(payload: Pick<PaymentPayload, "q" | "k">): CoinId | "USD" {
  return payload.q !== undefined && payload.k ? payload.k : "USD";
}

export function currencyDecimals(currency: CoinId | "USD"): number {
  return currency === "USD" ? USD_DECIMALS : TOKEN_DECIMALS[currency] ?? 6;
}

export function amountDue(payload: Pick<PaymentPayload, "a" | "q" | "k">): string {
  if (payload.q !== undefined) return payload.q;
  return formatAtomic(payloadCents(payload), USD_DECIMALS);
}

export function lineItems(payload: Pick<PaymentPayload, "s">): LineItem[] {
  return (payload.s ?? []).map(([name, quantity, unit]) => ({ name, quantity, unit }));
}

const coinAtomic = (amount: string, coin: CoinId): bigint => priceAtomic(amount, currencyDecimals(coin), `${coin} amounts can have at most ${currencyDecimals(coin)} decimals.`);

function moneyAtomic(value: unknown, decimals: number, what: string): bigint {
  if (typeof value !== "string" || !value.trim()) throw new PaylinkError(`${what} must be an amount.`);
  let atomic: bigint;
  try {
    atomic = toAtomic(value.trim(), decimals);
  } catch {
    throw new PaylinkError(`${what} must be an amount with at most ${decimals} decimals.`);
  }
  if (atomic < 0n) throw new PaylinkError(`${what} cannot be negative.`);
  return atomic;
}

function cleanText(value: unknown, max: number, what: string, multiline = false): string | null {
  if (value == null || value === "") return null;
  if (typeof value !== "string") throw new PaylinkError(`${what} must be text.`);
  const trimmed = tidyText(value, multiline);
  if (trimmed.length > max) throw new PaylinkError(`${what} can be at most ${max} characters.`);
  return trimmed || null;
}

export function isImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password && value.length <= IMAGE_MAX;
  } catch {
    return false;
  }
}

interface RichFields {
  t: string | null;
  d: string | null;
  p: string | null;
  s: ItemTuple[] | null;
  x: Adjustments | null;
}

function readRich(raw: Record<string, unknown>, totalAtomic: bigint, decimals: number): RichFields {
  const title = cleanText(raw["t"], TITLE_MAX, "The title");
  const note = cleanText(raw["d"], NOTE_MAX, "The note", true);
  const image = raw["p"] == null || raw["p"] === "" ? null : raw["p"];
  if (image !== null && (typeof image !== "string" || !isImageUrl(image))) {
    throw new PaylinkError("The product image must be an https link of at most 500 characters.");
  }
  let items: ItemTuple[] | null = null;
  let adjustments: Adjustments | null = null;
  if (raw["s"] != null) {
    if (!Array.isArray(raw["s"]) || !raw["s"].length) throw new PaylinkError("The order summary must list at least one item.");
    if (raw["s"].length > ITEMS_MAX) throw new PaylinkError(`The order summary can list at most ${ITEMS_MAX} items.`);
    items = raw["s"].map((entry: unknown, position) => {
      if (!Array.isArray(entry) || entry.length !== 3) throw new PaylinkError(`Item ${position + 1} is malformed.`);
      const name = cleanText(entry[0], ITEM_NAME_MAX, `The name of item ${position + 1}`);
      if (!name) throw new PaylinkError(`Item ${position + 1} needs a name.`);
      const quantity = entry[1];
      if (typeof quantity !== "number" || !Number.isSafeInteger(quantity) || quantity < 1 || quantity > QUANTITY_MAX) {
        throw new PaylinkError(`The quantity of item ${position + 1} must be a whole number from 1 to ${QUANTITY_MAX}.`);
      }
      moneyAtomic(entry[2], decimals, `The price of item ${position + 1}`);
      return [name, quantity, String(entry[2]).trim()];
    });
  }
  if (raw["x"] != null) {
    const source = raw["x"];
    if (typeof source !== "object" || Array.isArray(source)) throw new PaylinkError("The order adjustments are malformed.");
    const shaped = source as Record<string, unknown>;
    adjustments = {};
    for (const [key, what] of [["s", "Shipping"], ["t", "Tax"], ["d", "The discount"]] as const) {
      if (shaped[key] == null || shaped[key] === "") continue;
      moneyAtomic(shaped[key], decimals, what);
      adjustments[key] = String(shaped[key]).trim();
    }
    if (!Object.keys(adjustments).length) adjustments = null;
  }
  if (adjustments && !items) throw new PaylinkError("Shipping, tax and discounts need an order summary to apply to.");
  if (items) {
    const subtotal = items.reduce((sum, [, quantity, unit]) => sum + BigInt(quantity) * toAtomic(unit, decimals), 0n);
    const extra = (key: keyof Adjustments): bigint => (adjustments?.[key] ? toAtomic(adjustments[key], decimals) : 0n);
    const computed = subtotal + extra("s") + extra("t") - extra("d");
    if (computed !== totalAtomic) {
      const show = (atomic: bigint): string => {
        const text = formatAtomic(atomic < 0n ? 0n : atomic, decimals);
        return decimals === USD_DECIMALS ? Number(text).toFixed(USD_DECIMALS) : text;
      };
      throw new PaylinkError(`The order summary adds up to ${show(computed)}, not the amount requested (${show(totalAtomic)}).`);
    }
  }
  return { t: title, d: note, p: image, s: items, x: adjustments };
}

function hasRich(fields: RichFields, coinAmount: string | null): boolean {
  return coinAmount !== null || Object.values(fields).some((value) => value !== null);
}

function applyRich(payload: PaymentPayload, fields: RichFields): void {
  if (fields.t) payload.t = fields.t;
  if (fields.d) payload.d = fields.d;
  if (fields.p) payload.p = fields.p;
  if (fields.s) payload.s = fields.s;
  if (fields.x) payload.x = fields.x;
}

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function assertPin(coin: CoinId | null, network: NetworkId | null, addresses: AddressMap): void {
  if (!coin) {
    if (network) throw new PaylinkError("Pick a coin before pinning a network.");
    return;
  }
  if (!isCoin(coin)) throw new PaylinkError(`${String(coin)} is not a coin this gateway accepts.`);
  const rails = COIN_RAILS[coin];
  if (network) {
    if (!rails.includes(network)) throw new PaylinkError(`${coin} does not exist on ${network}.`);
    if (!addresses[network]) throw new PaylinkError(`This link has no ${network} address to receive ${coin}.`);
    return;
  }
  if (!rails.some((rail) => addresses[rail])) {
    throw new PaylinkError(`This link has no address on any network that settles ${coin}.`);
  }
}

function assertExtras(returnUrl: unknown, language: unknown, localAmount: unknown): void {
  if (returnUrl != null && (typeof returnUrl !== "string" || !isHttpUrl(returnUrl))) {
    throw new PaylinkError("The return address must be an http or https link.");
  }
  if (language != null && (typeof language !== "string" || !LANGUAGE_TAG.test(language))) {
    throw new PaylinkError("The language must be a code such as en or es-CO.");
  }
  if (localAmount != null && (typeof localAmount !== "string" || localAmount.length > LOCAL_AMOUNT_MAX)) {
    throw new PaylinkError("The local amount must be short text.");
  }
}

export function createPayload(options: CreatePayloadOptions): PaymentPayload {
  const {
    amountUsd = null, amountCoin = null, label, addresses, index, chainEnv, expiresAt = null, orderNumber,
    coin = null, network = null, returnUrl = null, language = null, localAmount = null,
  } = options;
  const coinAmount = amountCoin == null || String(amountCoin).trim() === "" ? null : String(amountCoin).trim();
  if (coinAmount !== null && amountUsd != null && String(amountUsd).trim() !== "") {
    throw new PaylinkError("Ask for an amount in dollars or in a coin, not both.");
  }
  if (coinAmount !== null && !coin) throw new PaylinkError("Pick the coin the amount is in.");
  const cents = coinAmount === null ? usdCents(amountUsd ?? "") : null;
  const totalAtomic = coinAmount !== null && coin ? coinAtomic(coinAmount, coin) : cents ?? 0n;
  const decimals = coinAmount !== null && coin ? currencyDecimals(coin) : USD_DECIMALS;
  const trimmedLabel = tidyText(String(label ?? ""));
  if (!trimmedLabel) throw new PaylinkError("Enter a label so the customer knows who they are paying.");
  if (!addresses || !Object.keys(addresses).length) {
    throw new PaylinkError("A payment link needs at least one receiving address.");
  }
  if (chainEnv !== "mainnet" && chainEnv !== "testnet") throw new PaylinkError("chainEnv must be mainnet or testnet.");
  if (expiresAt != null && !(Number.isFinite(expiresAt) && expiresAt > 0)) {
    throw new PaylinkError("The expiry must be a timestamp.");
  }
  if (!Number.isSafeInteger(index) || index < 0) throw new PaylinkError("The address index must be a whole number.");
  const reference = orderNumber ?? generateOrderNumber();
  if (!ORDER_REFERENCE.test(reference)) throw new PaylinkError("The order reference has characters a link cannot carry.");
  assertPin(coin, network, addresses);
  assertExtras(returnUrl, language, localAmount);
  const solanaReference = addresses.SOLANA ? readReference(options.reference ?? generateReference(), addresses) : null;
  const rich = readRich({
    t: options.title,
    d: options.note,
    p: options.imageUrl,
    s: options.items?.length ? options.items.map((item) => [item.name, item.quantity, item.unit]) : null,
    x: { s: options.shipping, t: options.tax, d: options.discount },
  }, totalAtomic, decimals);

  const payload: PaymentPayload = {
    v: hasRich(rich, coinAmount) || solanaReference ? PAYLINK_VERSION_RICH : PAYLINK_VERSION,
    o: reference,
    l: trimmedLabel.slice(0, LABEL_MAX),
    a: cents === null ? null : Number(formatAtomic(cents, USD_DECIMALS)),
    ...(coinAmount === null ? {} : { q: formatAtomic(totalAtomic, decimals) }),
    e: expiresAt == null ? null : Math.round(expiresAt),
    c: chainEnv,
    i: index,
    r: { ...addresses },
    ...(coin ? { k: coin } : {}),
    ...(coin && network ? { n: network } : {}),
    ...(returnUrl ? { u: returnUrl } : {}),
    ...(language ? { g: language } : {}),
    ...(localAmount ? { m: localAmount } : {}),
  };
  applyRich(payload, rich);
  if (solanaReference) payload.f = solanaReference;
  if (options.card) {
    assertCard(options.card, payload);
    payload.w = options.card;
  }
  if (options.conversions === false) payload.y = 0;
  if (options.fixed) payload.z = readFixed(options.fixed, payload);
  return payload;
}

function readFixed(value: unknown, payload: PaymentPayload): FixedAmounts {
  if (payload.a === null || payload.k || payload.e === null) throw new PaylinkError("Fixed amounts need a price in dollars, a deadline and no pinned coin.");
  if (!value || typeof value !== "object" || Array.isArray(value) || !Object.keys(value).length) throw new PaylinkError("The fixed amounts cannot be read.");
  return Object.fromEntries(Object.entries(value).map(([coin, entry]) => {
    if (!isCoin(coin) || !Array.isArray(entry) || entry.length < 2) throw new PaylinkError("The fixed amounts cannot be read.");
    const [amount, ...rails] = entry as unknown[];
    if (typeof amount !== "string" || !rails.every((rail) => isNetwork(rail) && COIN_RAILS[coin].includes(rail) && payload.r[rail])) throw new PaylinkError(`The fixed amount in ${coin} cannot be paid.`);
    return [coin, [formatAtomic(coinAtomic(amount, coin), currencyDecimals(coin)), ...rails]];
  })) as FixedAmounts;
}

function assertCard(card: unknown, payload: Pick<PaymentPayload, "r" | "k" | "q">): void {
  if (card !== "m" && card !== "c") throw new PaylinkError("The card option must be m (seller covers fees) or c (customer covers fees).");
  if (!payload.r.POLYGON) throw new PaylinkError("Card payments pay out in USDC on Polygon. Add a Polygon address to accept cards.");
  if (payload.q != null && payload.k !== "USDC") throw new PaylinkError("Card payments need an amount in dollars or USDC.");
}

export function acceptsConversions(payload: PaymentPayload): boolean {
  return payload.y !== 0;
}

export function acceptsCards(payload: PaymentPayload): boolean {
  return payload.w === "m" || payload.w === "c";
}

export function encodePayload(payload: PaymentPayload): string {
  return toBase64Url(JSON.stringify(payload));
}

function readAddresses(value: unknown): AddressMap {
  if (!value || typeof value !== "object") throw new PaylinkError("This payment link has no receiving address.");
  const addresses: AddressMap = {};
  for (const [network, address] of Object.entries(value)) {
    if (!isNetwork(network)) continue;
    if (typeof address !== "string" || !address || address.length > ADDRESS_MAX) {
      throw new PaylinkError("This payment link carries a malformed address.");
    }
    addresses[network] = address;
  }
  if (!Object.keys(addresses).length) throw new PaylinkError("This payment link has no receiving address.");
  return addresses;
}

export function decodePayload(encoded: string): PaymentPayload {
  if (!encoded) throw new PaylinkError("This payment link is empty.");
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(fromBase64Url(encoded)) as Record<string, unknown>;
  } catch {
    throw new PaylinkError("This payment link is damaged. Ask the seller for a new one.");
  }
  if (!raw || typeof raw !== "object") throw new PaylinkError("This payment link is damaged. Ask the seller for a new one.");
  const version = raw["v"];
  if (version !== PAYLINK_VERSION && version !== PAYLINK_VERSION_RICH) {
    throw new PaylinkError("This payment link was made by a different version of the software.");
  }
  const coinAmount = version === PAYLINK_VERSION_RICH && raw["q"] != null ? raw["q"] : null;
  if (coinAmount === null) {
    if (typeof raw["a"] !== "number" || !(raw["a"] > 0)) throw new PaylinkError("This payment link has no amount.");
    try {
      usdCents(raw["a"]);
    } catch {
      throw new PaylinkError("This payment link has an amount that cannot be charged.");
    }
  } else if (raw["a"] != null || typeof coinAmount !== "string" || !isCoin(raw["k"])) {
    throw new PaylinkError("This payment link has an amount that cannot be charged.");
  }
  if (typeof raw["o"] !== "string" || !ORDER_REFERENCE.test(raw["o"]) || typeof raw["l"] !== "string" || !tidyText(raw["l"])) {
    throw new PaylinkError("This payment link is missing its order details.");
  }
  if (raw["c"] !== "mainnet" && raw["c"] !== "testnet") throw new PaylinkError("This payment link does not say which network it is for.");
  const expiry = raw["e"] ?? null;
  if (expiry !== null && !(typeof expiry === "number" && Number.isFinite(expiry) && expiry > 0)) {
    throw new PaylinkError("This payment link has a damaged deadline.");
  }
  const index = raw["i"] ?? 0;
  if (typeof index !== "number" || !Number.isSafeInteger(index) || index < 0) {
    throw new PaylinkError("This payment link has a damaged address index.");
  }
  const addresses = readAddresses(raw["r"]);
  const coin = raw["k"] ?? null;
  const network = raw["n"] ?? null;
  if (coin !== null && !isCoin(coin)) throw new PaylinkError(`This payment link asks for something that cannot be paid: ${String(coin)} is not a coin this gateway accepts.`);
  if (network !== null && !isNetwork(network)) throw new PaylinkError("This payment link asks for something that cannot be paid: unknown network.");
  let rich: RichFields = { t: null, d: null, p: null, s: null, x: null };
  let solanaReference: string | null = null;
  try {
    assertPin(coin, network, addresses);
    solanaReference = readReference(raw["f"], addresses);
    assertExtras(raw["u"] ?? null, raw["g"] ?? null, raw["m"] ?? null);
    if (version === PAYLINK_VERSION_RICH) {
      const total = coinAmount !== null && coin ? coinAtomic(coinAmount as string, coin) : usdCents(raw["a"] as number);
      rich = readRich(raw, total, coinAmount !== null && coin ? currencyDecimals(coin) : USD_DECIMALS);
    }
  } catch (error) {
    throw new PaylinkError(`This payment link asks for something that cannot be paid: ${(error as Error).message}`);
  }

  const payload: PaymentPayload = {
    v: version,
    o: raw["o"],
    l: tidyText(raw["l"]).slice(0, LABEL_MAX),
    a: coinAmount === null ? raw["a"] as number : null,
    ...(coinAmount === null ? {} : { q: coinAmount as string }),
    e: expiry,
    c: raw["c"],
    i: index,
    r: addresses,
  };
  if (coin) payload.k = coin;
  if (coin && network) payload.n = network;
  if (typeof raw["u"] === "string") payload.u = raw["u"];
  if (typeof raw["g"] === "string") payload.g = raw["g"];
  if (typeof raw["m"] === "string") payload.m = raw["m"];
  applyRich(payload, rich);
  if (solanaReference) payload.f = solanaReference;
  if (raw["w"] != null) {
    try {
      assertCard(raw["w"], payload);
    } catch (error) {
      throw new PaylinkError(`This payment link asks for something that cannot be paid: ${(error as Error).message}`);
    }
    payload.w = raw["w"] as CardFeePayer;
  }
  if (raw["y"] != null) {
    if (raw["y"] !== 0) throw new PaylinkError("This payment link has an unreadable conversion setting.");
    payload.y = 0;
  }
  // A brand decides nothing about the payment, so a damaged one is left out instead of stopping it.
  if (typeof raw["b"] === "string" && raw["b"].length <= BRAND_MAX) payload.b = raw["b"];
  if (raw["z"] != null) {
    try {
      payload.z = readFixed(raw["z"], payload);
    } catch (error) {
      throw new PaylinkError(`This payment link asks for something that cannot be paid: ${(error as Error).message}`);
    }
  }
  return payload;
}

export function needsPriceWarning({ coin, expiresAt }: { coin: CoinId | null; expiresAt: number | null }): boolean {
  return Boolean(coin) && VOLATILE_COINS.has(coin ?? "") && expiresAt == null;
}

export function pinnedCoin(payload: PaymentPayload): CoinId | null {
  return payload.k ?? null;
}

export function pinnedNetwork(payload: PaymentPayload): NetworkId | null {
  return payload.n ?? null;
}

export function buildPaymentUrl(origin: string, payload: PaymentPayload): string {
  return `${origin.replace(/\/+$/, "")}/pay#${encodePayload(payload)}`;
}

export function isExpired(payload: PaymentPayload, now: number = Date.now()): boolean {
  return payload.e != null && now >= payload.e;
}

export function remainingMs(payload: PaymentPayload, now: number = Date.now()): number | null {
  return payload.e == null ? null : Math.max(0, payload.e - now);
}

export function availableCoins(payload: PaymentPayload): { coin: CoinId; rails: NetworkId[] }[] {
  const coin = pinnedCoin(payload);
  const network = pinnedNetwork(payload);
  return (Object.entries(COIN_RAILS) as [CoinId, readonly NetworkId[]][])
    .filter(([id]) => !coin || id === coin)
    .map(([id, rails]) => ({
      coin: id,
      rails: rails.filter((rail) => payload.r[rail] && (!network || rail === network) && (!payload.z || payload.z[id]?.slice(1).includes(rail))),
    }))
    .filter((entry) => entry.rails.length > 0);
}

export function quoteAmount(amountUsd: string | number, priceUsd: string | number | null | undefined, coin: string): string {
  if (priceUsd == null) throw new PaylinkError(`No price is available for ${coin} right now.`);
  let positive = false;
  try {
    positive = parseDecimal(priceUsd).digits > 0n;
  } catch {
    positive = false;
  }
  if (!positive) throw new PaylinkError(`No price is available for ${coin} right now.`);
  const precision = QUOTE_PRECISION[coin] ?? 6;
  const units = convertRoundingUp(usdCents(amountUsd), USD_DECIMALS, priceUsd, precision);
  return formatAtomic(units, precision);
}

export function dueInCoin(payload: PaymentPayload, coin: CoinId, priceUsd: string | number | null | undefined): string {
  if (payload.q !== undefined) {
    if (payload.k !== coin) throw new PaylinkError(`This request is priced in ${payload.k ?? "another coin"}, not ${coin}.`);
    return payload.q;
  }
  if (payload.z) {
    const fixed = payload.z[coin];
    if (!fixed) throw new PaylinkError(`This request cannot be paid in ${coin}.`);
    return fixed[0];
  }
  return quoteAmount(amountDue(payload), priceUsd, coin);
}

export interface PaymentUriOptions {
  networkId: NetworkId;
  address: string;
  amount: string;
  decimals: number;
  chainId?: number;
  tokenAddress?: string | null;
  orderNumber?: string;
  reference?: string | null;
  label?: string;
}

export function paymentUri({ networkId, address, amount, decimals, chainId, tokenAddress, orderNumber, reference, label }: PaymentUriOptions): string {
  if (networkId === "SOLANA") {
    const query = new URLSearchParams({ amount: formatAtomic(toAtomic(amount, decimals), decimals) });
    if (tokenAddress) query.set("spl-token", tokenAddress);
    if (reference) query.set("reference", reference);
    if (label) query.set("label", label);
    if (orderNumber) query.set("message", orderNumber);
    return `solana:${address}?${query.toString()}`;
  }
  if (networkId === "BITCOIN") {
    const query = new URLSearchParams({ amount });
    if (orderNumber) query.set("message", orderNumber);
    return `bitcoin:${address}?${query.toString()}`;
  }
  if (networkId === "MONERO") {
    const query = new URLSearchParams({ tx_amount: amount });
    if (label) query.set("recipient_name", label);
    if (orderNumber) query.set("tx_description", orderNumber);
    return `monero:${address}?${query.toString().replace(/\+/g, "%20")}`;
  }
  if (networkId === "TRON") return address;
  const atomic = toAtomic(amount, decimals);
  if (!tokenAddress) return `ethereum:${address}@${chainId}?value=${atomic}`;
  return `ethereum:${tokenAddress}@${chainId}/transfer?address=${address}&uint256=${atomic}`;
}
