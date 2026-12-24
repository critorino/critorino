import assert from "node:assert/strict";
import { test } from "node:test";

import {
  COIN_RAILS,
  availableCoins,
  buildPaymentUrl,
  cardAmount,
  createPayload,
  decodePayload,
  encodePayload,
  generateOrderNumber,
  isExpired,
  needsPriceWarning,
  paymentUri,
  quoteAmount,
  type CreatePayloadOptions,
  type PaymentPayload,
} from "../src/paylink.ts";
import { toAtomic } from "../src/amounts.ts";

const ADDRESSES = {
  BITCOIN: "tb1qghecgkbrl0kfr4d0mfgu0p6m9dqe6gkqzq0hqs",
  ETHEREUM: "0xa5B3F2Bc1234567890123456789012345678AbCd",
  BASE: "0xa5B3F2Bc1234567890123456789012345678AbCd",
  TRON: "TNjTmYM3H9pQrStUvWxYz1234567890Ab",
};

const base = (over: Partial<CreatePayloadOptions> = {}): PaymentPayload => createPayload({
  amountUsd: 49.99, label: "Critorino Store", addresses: ADDRESSES,
  index: 3, chainEnv: "testnet", ...over,
});

const forge = (payload: Record<string, unknown>): string => encodePayload(payload as unknown as PaymentPayload);

test("a payload survives the round trip through a URL", () => {
  const payload = base();
  assert.deepEqual(decodePayload(encodePayload(payload)), payload);
});

test("the payload rides in the fragment, never the query string", () => {
  const url = buildPaymentUrl("https://pay.example.com/", base());
  assert.match(url, /^https:\/\/pay\.example\.com\/pay#/);
  assert.ok(!url.includes("?"));
});

test("base64url encoding survives being pasted into a chat or email", () => {
  assert.match(encodePayload(base({ label: "Ünicode ~ Store / Seller + Co" })), /^[A-Za-z0-9_-]+$/);
});

test("non-ASCII labels come back intact", () => {
  assert.equal(decodePayload(encodePayload(base({ label: "Café Ñandú 東京" }))).l, "Café Ñandú 東京");
});

test("a link with no amount is refused", () => {
  assert.throws(() => base({ amountUsd: 0 }), /greater than zero/);
  assert.throws(() => base({ amountUsd: -5 }), /greater than zero/);
  assert.throws(() => base({ amountUsd: "" }), /greater than zero/);
  assert.throws(() => base({ amountUsd: "1,250" }), /plain number, like 25 or 1250\.50/);
});

test("a dollar amount with sub-cent precision is refused, not rounded", () => {
  assert.throws(() => base({ amountUsd: "49.999" }), /two decimals/);
});

test("a link with no label is refused", () => {
  assert.throws(() => base({ label: "   " }), /label/);
});

test("a link must say which chain environment it is for", () => {
  assert.throws(() => base({ chainEnv: "staging" as "mainnet" }), /mainnet or testnet/);
});

test("a damaged link fails loudly instead of rendering half a payment", () => {
  assert.throws(() => decodePayload("not-valid-base64!!"), /damaged/);
  assert.throws(() => decodePayload(""), /empty/);
});

test("a link from a future format is rejected, not guessed at", () => {
  assert.throws(() => decodePayload(forge({ ...base(), v: 99 })), /different version/);
});

test("a tampered link that drops the addresses is rejected", () => {
  assert.throws(() => decodePayload(forge({ ...base(), r: {} })), /receiving address/);
});

test("a tampered link with a non-string address is rejected", () => {
  assert.throws(() => decodePayload(forge({ ...base(), r: { BITCOIN: 42 } })), /malformed address/);
});

test("a tampered link with a broken deadline or index is rejected", () => {
  assert.throws(() => decodePayload(forge({ ...base(), e: "soon" })), /deadline/);
  assert.throws(() => decodePayload(forge({ ...base(), i: -1 })), /index/);
  assert.throws(() => decodePayload(forge({ ...base(), i: 1.5 })), /index/);
});

test("a tampered amount with sub-cent precision is rejected", () => {
  assert.throws(() => decodePayload(forge({ ...base(), a: 0.001 })), /cannot be charged/);
});

test("only coins the link can actually receive are offered", () => {
  const coins = availableCoins(base());
  assert.deepEqual(coins.find((entry) => entry.coin === "USDC")?.rails, ["ETHEREUM", "BASE"]);
  assert.deepEqual(coins.find((entry) => entry.coin === "BTC")?.rails, ["BITCOIN"]);
});

test("USDC is never offered on TRON", () => {
  assert.ok(!COIN_RAILS.USDC.includes("TRON"));
  const coins = availableCoins(base({ addresses: { TRON: ADDRESSES.TRON } }));
  assert.deepEqual(coins.map((entry) => entry.coin), ["USDT"]);
});

test("a coin with no address on this link disappears entirely", () => {
  const coins = availableCoins(base({ addresses: { BITCOIN: ADDRESSES.BITCOIN } }));
  assert.deepEqual(coins.map((entry) => entry.coin), ["BTC"]);
});

test("expiry is honoured, and an open-ended link never expires", () => {
  const deadline = Date.now() + 60_000;
  assert.equal(isExpired(base({ expiresAt: deadline }), deadline - 1), false);
  assert.equal(isExpired(base({ expiresAt: deadline }), deadline), true);
  assert.equal(isExpired(base()), false);
});

test("order numbers avoid glyphs that get misread aloud", () => {
  for (let attempt = 0; attempt < 200; attempt += 1) {
    assert.match(generateOrderNumber(), /^CRT-[23456789ABCDEFGHJKMNPQRSTWXYZ]{4}-[23456789ABCDEFGHJKMNPQRSTWXYZ]{4}$/);
  }
});

test("order numbers do not collide in bulk", () => {
  const seen = new Set<string>();
  for (let attempt = 0; attempt < 5000; attempt += 1) seen.add(generateOrderNumber());
  assert.equal(seen.size, 5000);
});

test("a host store's own order reference is accepted", () => {
  assert.equal(decodePayload(encodePayload(base({ orderNumber: "JUL-200731262046" }))).o, "JUL-200731262046");
});

test("an order reference that could inject markup is refused", () => {
  assert.throws(() => base({ orderNumber: "<img src=x>" }), /order reference/);
});

test("a quote always rounds up, never down", () => {
  assert.equal(quoteAmount(100, 3, "USDC"), "33.34");
  assert.equal(quoteAmount(10, 60000, "BTC"), "0.00016667");
});

test("a quote that is already exact is not nudged up a unit", () => {
  assert.equal(quoteAmount(50, 2, "USDC"), "25");
  assert.equal(quoteAmount(100, 100, "ETH"), "1");
  assert.equal(quoteAmount("0.3", "0.1", "USDC"), "3");
});

test("a tiny quote is a plain decimal, never exponent notation", () => {
  const quote = quoteAmount("0.01", 100000, "BTC");
  assert.equal(quote, "0.0000001");
  assert.equal(toAtomic(quote, 8), 10n);
});

test("a price given in exponent notation is read exactly", () => {
  assert.equal(quoteAmount(1, 1e-7, "USDC"), "10000000");
});

test("a missing price refuses to quote rather than charging zero", () => {
  assert.throws(() => quoteAmount(50, 0, "BTC"), /No price/);
  assert.throws(() => quoteAmount(50, undefined, "ETH"), /No price/);
  assert.throws(() => quoteAmount(50, "n/a", "ETH"), /No price/);
});

test("Bitcoin gets a BIP-21 URI carrying the amount and order number", () => {
  const uri = paymentUri({
    decimals: 8, networkId: "BITCOIN", address: ADDRESSES.BITCOIN,
    amount: "0.00123456", orderNumber: "CRT-AB23-CD45",
  });
  assert.match(uri, /^bitcoin:tb1qghecgkbrl0kfr4d0mfgu0p6m9dqe6gkqzq0hqs\?/);
  assert.ok(uri.includes("amount=0.00123456"));
  assert.ok(uri.includes("message=CRT-AB23-CD45"));
});

test("native ETH gets an EIP-681 URI in wei, with the chain id", () => {
  const uri = paymentUri({ decimals: 18, networkId: "ETHEREUM", address: ADDRESSES.ETHEREUM, amount: "0.05", chainId: 11155111 });
  assert.equal(uri, `ethereum:${ADDRESSES.ETHEREUM}@11155111?value=50000000000000000`);
});

test("an ERC-20 URI targets the token contract and passes the recipient as an argument", () => {
  const token = "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238";
  const uri = paymentUri({
    decimals: 6, networkId: "ETHEREUM", address: ADDRESSES.ETHEREUM,
    amount: "49.99", chainId: 11155111, tokenAddress: token,
  });
  assert.equal(uri, `ethereum:${token}@11155111/transfer?address=${ADDRESSES.ETHEREUM}&uint256=49990000`);
});

test("an 18-decimal stablecoin on BNB Smart Chain is asked for in its own units", () => {
  const token = "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d";
  const uri = paymentUri({ decimals: 18, networkId: "BNB", address: ADDRESSES.ETHEREUM, amount: "25.00", chainId: 56, tokenAddress: token });
  assert.equal(uri, `ethereum:${token}@56/transfer?address=${ADDRESSES.ETHEREUM}&uint256=25000000000000000000`);
});

test("TRON falls back to a bare address because it has no URI standard", () => {
  assert.equal(paymentUri({ decimals: 6, networkId: "TRON", address: ADDRESSES.TRON, amount: "49.99" }), ADDRESSES.TRON);
});

test("an unpinned link carries no pin keys, so older checkouts read it unchanged", () => {
  const payload = base();
  assert.ok(!("k" in payload));
  assert.ok(!("n" in payload));
});

test("pinning a coin narrows the menu to that coin alone", () => {
  assert.deepEqual(availableCoins(base({ coin: "BTC" })).map((entry) => entry.coin), ["BTC"]);
});

test("pinning a network narrows the rails too", () => {
  assert.deepEqual(availableCoins(base({ coin: "USDC", network: "BASE" })), [{ coin: "USDC", rails: ["BASE"] }]);
});

test("a pinned coin still lists every rail when no network is fixed", () => {
  assert.deepEqual(availableCoins(base({ coin: "USDC" }))[0]?.rails, ["ETHEREUM", "BASE"]);
});

test("USDC cannot be pinned to TRON", () => {
  assert.throws(() => base({ coin: "USDC", network: "TRON" }), /does not exist on TRON/);
});

test("a coin cannot be pinned to a rail this link has no address for", () => {
  assert.throws(() => base({ coin: "USDC", network: "ARBITRUM" }), /no ARBITRUM address/);
});

test("a coin with no usable rail on this link is refused", () => {
  assert.throws(() => base({ addresses: { BITCOIN: ADDRESSES.BITCOIN }, coin: "USDC" }), /no address on any network that settles USDC/);
});

test("a network without a coin is refused rather than silently ignored", () => {
  assert.throws(() => base({ network: "BASE" }), /Pick a coin/);
});

test("an unknown coin is refused", () => {
  assert.throws(() => base({ coin: "DOGE" as "BTC" }), /not a coin this gateway accepts/);
});

test("a tampered link pinning an impossible pair is rejected on decode", () => {
  assert.throws(() => decodePayload(forge({ ...base(), k: "USDC", n: "TRON" })), /cannot be paid/);
});

test("a tampered link pinning a rail with no address is rejected on decode", () => {
  assert.throws(() => decodePayload(forge({ ...base(), k: "USDT", n: "POLYGON" })), /cannot be paid/);
});

test("a pinned link round-trips through the URL intact", () => {
  const back = decodePayload(encodePayload(base({ coin: "USDT", network: "TRON" })));
  assert.equal(back.k, "USDT");
  assert.equal(back.n, "TRON");
});

test("a return address that is not http or https is refused on creation and decode", () => {
  assert.throws(() => base({ returnUrl: "javascript:alert(1)" }), /return address/);
  assert.throws(() => decodePayload(forge({ ...base(), u: "javascript:alert(1)" })), /cannot be paid/);
});

test("return address, language and local amount round-trip", () => {
  const back = decodePayload(encodePayload(base({ returnUrl: "https://shop.example/thanks", language: "es-CO", localAmount: "$ 200.000 COP" })));
  assert.equal(back.u, "https://shop.example/thanks");
  assert.equal(back.g, "es-CO");
  assert.equal(back.m, "$ 200.000 COP");
});

test("a fixed BTC or ETH amount with no deadline is flagged", () => {
  assert.equal(needsPriceWarning({ coin: "BTC", expiresAt: null }), true);
  assert.equal(needsPriceWarning({ coin: "ETH", expiresAt: null }), true);
});

test("a deadline turns the printed figure back into a quote", () => {
  assert.equal(needsPriceWarning({ coin: "BTC", expiresAt: Date.now() + 1_800_000 }), false);
});

test("stablecoins and open links are not flagged", () => {
  assert.equal(needsPriceWarning({ coin: "USDC", expiresAt: null }), false);
  assert.equal(needsPriceWarning({ coin: null, expiresAt: null }), false);
});

test("a card amount is always whole cents, rounded up for the seller", () => {
  assert.equal(cardAmount({ a: 25 }), "25");
  assert.equal(cardAmount({ a: null, q: "25.007503" }), "25.01");
  assert.equal(cardAmount({ a: null, q: "25.5" }), "25.5");
});
