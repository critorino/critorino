import {
  COIN_RAILS,
  createPayload,
  decodePayload,
  PaylinkError,
  type AddressMap,
  type CoinId,
  type LineItem,
  type NetworkId,
  type PaymentPayload,
} from "./paylink.ts";

const NETWORK_ALIASES: Readonly<Record<string, NetworkId>> = Object.freeze({
  bitcoin: "BITCOIN", btc: "BITCOIN",
  ethereum: "ETHEREUM", eth: "ETHEREUM",
  base: "BASE",
  arbitrum: "ARBITRUM", arb: "ARBITRUM",
  polygon: "POLYGON", pol: "POLYGON", matic: "POLYGON",
  tron: "TRON", trx: "TRON",
  bsc: "BNB", bnb: "BNB", binance: "BNB",
  solana: "SOLANA", sol: "SOLANA",
  monero: "MONERO", xmr: "MONERO",
});

const SINGLE = new Set([
  "amount", "currency", "name", "coin", "network", "ref", "expires", "title", "note", "image",
  "shipping", "tax", "discount", "return", "lang", "env", "local", "reference", "card", "swap",
]);
const REPEATED = new Set(["to", "item"]);
const ORDER_ALPHABET = "23456789ABCDEFGHJKMNPQRSTWXYZ";

function cardFrom(value: string | null): "m" | "c" | null {
  if (value == null) return null;
  const choice = value.trim().toLowerCase();
  if (choice === "seller" || choice === "yes" || choice === "1") return "m";
  if (choice === "customer") return "c";
  throw new PaylinkError("card must be seller (you cover the card fees) or customer (they do).");
}

function conversionsFrom(value: string | null): boolean {
  if (value == null) return true;
  const choice = value.trim().toLowerCase();
  if (choice === "on" || choice === "yes" || choice === "1") return true;
  if (choice === "off" || choice === "no" || choice === "0") return false;
  throw new PaylinkError("swap must be on or off.");
}

export function isReadableLink(fragment: string): boolean {
  return fragment.includes("=");
}

function networkFrom(value: string): NetworkId {
  const network = NETWORK_ALIASES[value.trim().toLowerCase()];
  if (!network) throw new PaylinkError(`"${value}" is not a network this checkout accepts. Use one of: bitcoin, ethereum, base, arbitrum, polygon, tron, bsc, solana, monero.`);
  return network;
}

function coinFrom(value: string): CoinId {
  const coin = value.trim().toUpperCase();
  if (!Object.hasOwn(COIN_RAILS, coin)) throw new PaylinkError(`"${value}" is not a coin this checkout accepts. Use BTC, ETH, BNB, SOL, USDC, USDT or XMR.`);
  return coin as CoinId;
}

function fnv1a(bytes: Uint8Array, seed: number): number {
  let hash = seed;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

function group(hash: number): string {
  let text = "";
  let rest = hash;
  for (let position = 0; position < 4; position += 1) {
    text += ORDER_ALPHABET[rest % ORDER_ALPHABET.length];
    rest = Math.floor(rest / ORDER_ALPHABET.length);
  }
  return text;
}

function stableReference(fragment: string): string {
  const bytes = new TextEncoder().encode(fragment);
  return `REQ-${group(fnv1a(bytes, 0x811c9dc5))}-${group(fnv1a(bytes, 0x050c5d1f))}`;
}

/** A time without a zone is UTC, so that it ends at the same moment for everyone. The + of a zone often arrives as a space. */
function expiryFrom(value: string): number {
  const text = value.trim().replace(/ (\d{2}:?\d{2})$/, "+$1");
  const epoch = /^\d{12,14}$/.test(text) ? Number(text) : Date.parse(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}Z`);
  if (!Number.isFinite(epoch) || epoch <= 0 || !/\d{4}-\d{2}-\d{2}T|^\d{12,14}$/.test(text)) {
    throw new PaylinkError("expires must be a date and time such as 2026-12-31T18:00:00Z, or epoch milliseconds.");
  }
  return epoch;
}

function itemFrom(value: string, position: number): LineItem {
  const parts = value.split("|");
  if (parts.length < 3) throw new PaylinkError(`item ${position + 1} must read name|quantity|unit price, for example Logo design|1|120.00`);
  const unit = (parts.pop() ?? "").trim();
  const quantityText = (parts.pop() ?? "").trim();
  if (!/^\d+$/.test(quantityText)) throw new PaylinkError(`The quantity of item ${position + 1} must be a whole number.`);
  return { name: parts.join("|").trim(), quantity: Number(quantityText), unit };
}

export function parseReadableLink(fragment: string): PaymentPayload {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(fragment);
  } catch {
    throw new PaylinkError("This payment link is damaged. Ask the seller for a new one.");
  }
  for (const key of new Set(params.keys())) {
    if (!SINGLE.has(key) && !REPEATED.has(key)) throw new PaylinkError(`"${key}" is not a field a payment link can carry.`);
    if (SINGLE.has(key) && params.getAll(key).length > 1) throw new PaylinkError(`"${key}" appears more than once.`);
  }
  const get = (key: string): string | null => {
    const value = params.get(key);
    return value === null || value.trim() === "" ? null : value.trim();
  };

  const addresses: AddressMap = {};
  for (const entry of params.getAll("to")) {
    const split = entry.indexOf(":");
    if (split < 1) throw new PaylinkError(`to must read network:address, for example ethereum:0x...; got "${entry}".`);
    const network = networkFrom(entry.slice(0, split));
    if (addresses[network]) throw new PaylinkError(`Two addresses were given for ${network}.`);
    addresses[network] = entry.slice(split + 1).trim();
  }
  const amount = get("amount");
  if (!amount) throw new PaylinkError("amount is required.");
  const name = get("name");
  if (!name) throw new PaylinkError("name is required: it tells the customer who they are paying.");
  const currency = (get("currency") ?? "USD").toUpperCase();
  const priceCoin = currency === "USD" ? null : coinFrom(currency);
  const pinnedCoin = get("coin") ? coinFrom(get("coin") ?? "") : null;
  if (priceCoin && pinnedCoin && priceCoin !== pinnedCoin) throw new PaylinkError("currency and coin name different coins.");
  const env = get("env") ?? "mainnet";
  if (env !== "mainnet" && env !== "testnet") throw new PaylinkError("env must be mainnet or testnet.");
  const expires = get("expires");
  const reference = get("ref");

  const solanaReference = get("reference");
  const payload = createPayload({
    amountUsd: priceCoin ? null : amount,
    amountCoin: priceCoin ? amount : null,
    label: name,
    addresses,
    index: 0,
    chainEnv: env,
    expiresAt: expires ? expiryFrom(expires) : null,
    orderNumber: reference ?? stableReference(fragment),
    coin: priceCoin ?? pinnedCoin,
    network: get("network") ? networkFrom(get("network") ?? "") : null,
    returnUrl: get("return"),
    language: get("lang"),
    localAmount: get("local"),
    title: get("title"),
    note: get("note"),
    imageUrl: get("image"),
    items: params.getAll("item").map(itemFrom),
    shipping: get("shipping"),
    tax: get("tax"),
    discount: get("discount"),
    reference: solanaReference,
    card: cardFrom(get("card")),
    conversions: conversionsFrom(get("swap")),
  });
  if (!solanaReference) delete payload.f;
  return payload;
}

export function decodeLink(fragment: string): PaymentPayload {
  return isReadableLink(fragment) ? parseReadableLink(fragment) : decodePayload(fragment);
}
