import assert from "node:assert/strict";
import { test } from "node:test";

import { invoiceFromPayload } from "../src/invoices.ts";
import {
  createPayload,
  decodePayload,
  dueInCoin,
  encodePayload,
  paymentUri,
  PAYLINK_VERSION,
  PAYLINK_VERSION_RICH,
  acceptsCards,
  acceptsConversions,
  type CreatePayloadOptions,
  type PaymentPayload,
} from "../src/paylink.ts";
import { base58Decode } from "../src/base58.ts";
import { decodeLink, isReadableLink, parseReadableLink } from "../src/readable-link.ts";
import { emailSnippet, receiptHtml, receiptPdf, type ReceiptData } from "../src/receipt.ts";
import { formatMoney, orderSummary, requestedText } from "../src/summary.ts";

const EVM = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const BTC = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";
const MATRIX = { size: 3, data: Uint8Array.from([1, 0, 1, 0, 1, 0, 1, 0, 1]) };

const rich = (over: Partial<CreatePayloadOptions> = {}): PaymentPayload => createPayload({
  amountUsd: "45.00",
  label: "Ana's Ceramics",
  addresses: { ETHEREUM: EVM, BITCOIN: BTC },
  index: 0,
  chainEnv: "mainnet",
  orderNumber: "CRT-4KTQ-9WHM",
  title: "Two mugs",
  items: [{ name: "Glazed mug", quantity: 2, unit: "20.00" }],
  shipping: "7.50",
  discount: "2.50",
  ...over,
});

test("a plain request stays on format 1 so older checkouts still open it", () => {
  const payload = createPayload({ amountUsd: "10", label: "Shop", addresses: { ETHEREUM: EVM }, index: 0, chainEnv: "mainnet" });
  assert.equal(payload.v, PAYLINK_VERSION);
  assert.equal(payload.t, undefined);
});

test("a request with a summary uses format 2 and survives the round trip", () => {
  const payload = rich({ note: "Thanks!\nShips Monday.", imageUrl: "https://cdn.example.com/mug.jpg" });
  assert.equal(payload.v, PAYLINK_VERSION_RICH);
  const back = decodePayload(encodePayload(payload));
  assert.deepEqual(back, payload);
  assert.equal(back.d, "Thanks!\nShips Monday.");
});

test("the order summary must add up to the amount requested", () => {
  assert.throws(() => rich({ amountUsd: "46.00" }), /adds up to 45\.00, not the amount requested \(46\.00\)/);
  assert.throws(() => rich({ discount: null, shipping: null, amountUsd: "40.00", tax: "0.01" }), /adds up to 40\.01/);
});

test("a forged link whose summary does not match its amount is refused", () => {
  const payload = rich();
  const forged = { ...payload, a: 1 };
  assert.throws(() => decodePayload(encodePayload(forged)), /adds up to/);
});

test("adjustments without items, bad quantities and bad prices are refused", () => {
  assert.throws(() => rich({ items: null }), /need an order summary/);
  assert.throws(() => rich({ items: [{ name: "Mug", quantity: 0, unit: "45" }], shipping: null, discount: null }), /whole number from 1/);
  assert.throws(() => rich({ items: [{ name: "Mug", quantity: 1, unit: "45.001" }], shipping: null, discount: null }), /at most 2 decimals/);
  assert.throws(() => rich({ items: [{ name: " ", quantity: 1, unit: "45" }], shipping: null, discount: null }), /needs a name/);
});

test("only an https image link is accepted", () => {
  assert.throws(() => rich({ imageUrl: "http://cdn.example.com/a.jpg" }), /https link/);
  assert.throws(() => rich({ imageUrl: "javascript:alert(1)" }), /https link/);
  assert.throws(() => rich({ imageUrl: "https://user:pass@cdn.example.com/a.jpg" }), /https link/);
  assert.equal(rich({ imageUrl: "https://cdn.example.com/a.jpg" }).p, "https://cdn.example.com/a.jpg");
});

test("titles lose control characters; notes keep line breaks", () => {
  const payload = rich({ title: "Two\u0007 mugs\n", note: "Line one\r\nLine two" });
  assert.equal(payload.t, "Two  mugs");
  assert.equal(payload.d, "Line one\nLine two");
  assert.throws(() => rich({ title: "x".repeat(121) }), /at most 120/);
});

test("a request priced in a coin needs that coin and carries no dollar amount", () => {
  const payload = createPayload({ amountCoin: "0.0015", coin: "BTC", label: "Ana", addresses: { BITCOIN: BTC }, index: 0, chainEnv: "mainnet" });
  assert.equal(payload.a, null);
  assert.equal(payload.q, "0.0015");
  assert.equal(dueInCoin(payload, "BTC", null), "0.0015");
  assert.throws(() => dueInCoin(payload, "ETH", "3000"), /priced in BTC/);
  assert.throws(() => createPayload({ amountCoin: "1", label: "Ana", addresses: { BITCOIN: BTC }, index: 0, chainEnv: "mainnet" }), /Pick the coin/);
  assert.throws(() => createPayload({ amountCoin: "0.000000001", coin: "BTC", label: "Ana", addresses: { BITCOIN: BTC }, index: 0, chainEnv: "mainnet" }), /at most 8 decimals/);
  assert.throws(() => createPayload({ amountCoin: "1", amountUsd: "5", coin: "BTC", label: "Ana", addresses: { BITCOIN: BTC }, index: 0, chainEnv: "mainnet" }), /not both/);
  assert.deepEqual(decodePayload(encodePayload(payload)), payload);
});

test("a coin-priced invoice expects that exact amount without a quote", () => {
  const payload = createPayload({ amountCoin: "25", coin: "USDC", network: "ETHEREUM", label: "Ana", addresses: { ETHEREUM: EVM }, index: 0, chainEnv: "mainnet" });
  const invoice = invoiceFromPayload(payload);
  assert.equal(invoice.amountUsd, null);
  assert.equal(invoice.amountCoin, "25");
  assert.deepEqual(invoice.expected, { coin: "USDC", networkId: "ETHEREUM", atomic: "25000000", decimals: 6 });
});

test("the summary formats every line exactly, in the request currency", () => {
  const summary = orderSummary(rich());
  assert.equal(summary.total, "$45.00");
  assert.deepEqual(summary.lines, [{ name: "Glazed mug", quantity: 2, unit: "$20.00", total: "$40.00" }]);
  assert.deepEqual(summary.adjustments, [{ label: "Shipping", amount: "$7.50" }, { label: "Discount", amount: "-$2.50" }]);
  assert.equal(formatMoney("1234.5", "ETH"), "1,234.5 ETH");
  assert.equal(formatMoney("1234.5", "ETH", "es-CO"), "1.234,5 ETH");
  const coin = createPayload({ amountCoin: "0.3", coin: "ETH", label: "Ana", addresses: { ETHEREUM: EVM }, index: 0, chainEnv: "mainnet", items: [{ name: "Print", quantity: 3, unit: "0.1" }] });
  assert.equal(requestedText(coin), "0.3 ETH");
  assert.equal(orderSummary(coin).lines[0]?.total, "0.3 ETH");
});

test("receipts and the PDF show the title, items and total", () => {
  const payload = rich();
  const summary = orderSummary(payload);
  const data: ReceiptData = { orderNumber: payload.o, label: payload.l, requested: summary.total, summary, coins: ["BTC"], paymentUrl: "https://pay.example.com/pay#x" };
  const html = receiptHtml(data, MATRIX);
  for (const needle of ["Two mugs", "Glazed mug", "&times; 2", "$40.00", "Shipping", "-$2.50", "$45.00"]) assert.ok(html.includes(needle), needle);
  assert.ok(emailSnippet(data).includes("Two mugs"));
  const pdf = String.fromCharCode(...receiptPdf(data, MATRIX));
  assert.match(pdf, /2 x Glazed mug: \$40\.00/);
  assert.match(pdf, /Total: \$45\.00/);
});

test("an agent can write a link by hand and it decodes to the same rules", () => {
  const fragment = `to=ethereum:${EVM}&to=bitcoin:${BTC}&amount=45.00&name=Ana%27s%20Ceramics&title=Two%20mugs`
    + "&item=Glazed%20mug|2|20.00&shipping=7.50&discount=2.50&ref=INV-1001&expires=2030-01-01T00:00:00Z";
  assert.ok(isReadableLink(fragment));
  const payload = parseReadableLink(fragment);
  assert.equal(payload.o, "INV-1001");
  assert.equal(payload.l, "Ana's Ceramics");
  assert.equal(payload.a, 45);
  assert.deepEqual(payload.r, { ETHEREUM: EVM, BITCOIN: BTC });
  assert.deepEqual(payload.s, [["Glazed mug", 2, "20.00"]]);
  assert.equal(payload.e, Date.UTC(2030, 0, 1));
  assert.deepEqual(decodeLink(fragment), payload);
});

test("a hand-written link without a reference gets the same reference every time", () => {
  const fragment = `to=base:${EVM}&amount=12&name=Ana`;
  const first = parseReadableLink(fragment).o;
  assert.match(first, /^REQ-[2-9A-Z]{4}-[2-9A-Z]{4}$/);
  assert.equal(parseReadableLink(fragment).o, first);
  assert.notEqual(parseReadableLink(`${fragment}&title=x`).o, first);
});

test("hand-written links can be priced in a coin and use network nicknames", () => {
  const payload = parseReadableLink(`to=eth:${EVM}&amount=25&currency=usdc&name=Ana&env=testnet`);
  assert.equal(payload.q, "25");
  assert.equal(payload.k, "USDC");
  assert.equal(payload.c, "testnet");
});

test("a deadline ends at the same moment for everyone, whatever its time zone", () => {
  const ends = (expires: string) => parseReadableLink(`to=ethereum:${EVM}&amount=5&name=Ana&expires=${expires}`).e;
  const noon = Date.UTC(2030, 0, 1, 12);
  for (const text of ["2030-01-01T12:00:00Z", "2030-01-01T12:00:00", "2030-01-01T12:00", "2030-01-01T14:00:00%2B02:00", "2030-01-01T14:00:00+02:00", "2030-01-01T07:00:00-05:00", String(noon)]) assert.equal(ends(text), noon, text);
});

test("a name cannot turn the words after it around", () => {
  assert.equal(parseReadableLink(`to=ethereum:${EVM}&amount=5&name=Ana%E2%80%AE%0ACeramics`).l, "Ana Ceramics");
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5&name=%E2%80%AE`), /label/);
});

test("hand-written links explain their mistakes", () => {
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&name=Ana`), /amount is required/);
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5`), /name is required/);
  assert.throws(() => parseReadableLink(`to=dogecoin:abc&amount=5&name=Ana`), /not a network/);
  assert.throws(() => parseReadableLink(`to=${EVM}&amount=5&name=Ana`), /network:address/);
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5&name=Ana&amout=6`), /"amout" is not a field/);
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5&amount=6&name=Ana`), /more than once/);
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5&name=Ana&expires=tomorrow`), /expires must be/);
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5&name=Ana&item=Mug|x|5`), /whole number/);
  assert.throws(() => parseReadableLink(`to=ethereum:${EVM}&amount=5&name=Ana&currency=BTC`), /no address on any network that settles BTC/);
});

test("an encoded link is never mistaken for a hand-written one", () => {
  const encoded = encodePayload(rich());
  assert.ok(!isReadableLink(encoded));
  assert.deepEqual(decodeLink(encoded), rich());
});

test("a readable link accepts bsc and bnb for BNB Smart Chain and can price in BNB", () => {
  const payload = parseReadableLink(`to=bsc:${EVM}&amount=0.05&currency=BNB&name=Shop`);
  assert.deepEqual(Object.keys(payload.r), ["BNB"]);
  assert.equal(payload.k, "BNB");
  assert.equal(payload.q, "0.05");
  assert.equal(parseReadableLink(`to=bnb:${EVM}&amount=5&name=Shop`).r["BNB"], EVM);
});

const SOL = "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk";

test("a link with a Solana address carries its own 32-byte Solana Pay reference", () => {
  const payload = createPayload({ amountUsd: "10", label: "Shop", addresses: { SOLANA: SOL }, index: 0, chainEnv: "mainnet" });
  assert.equal(payload.v, PAYLINK_VERSION_RICH);
  assert.equal(base58Decode(payload.f ?? "")?.length, 32);
  assert.notEqual(payload.f, createPayload({ amountUsd: "10", label: "Shop", addresses: { SOLANA: SOL }, index: 0, chainEnv: "mainnet" }).f);
  assert.equal(decodePayload(encodePayload(payload)).f, payload.f);
});

test("a damaged reference, or one without a Solana address, is refused", () => {
  const payload = createPayload({ amountUsd: "10", label: "Shop", addresses: { SOLANA: SOL }, index: 0, chainEnv: "mainnet" });
  assert.throws(() => decodePayload(encodePayload({ ...payload, f: "0OIl" })), /reference is malformed/);
  const plain = createPayload({ amountUsd: "10", label: "Shop", addresses: { ETHEREUM: EVM }, index: 0, chainEnv: "mainnet" });
  assert.throws(() => decodePayload(encodePayload({ ...plain, v: PAYLINK_VERSION_RICH, f: payload.f ?? "" })), /needs a Solana address/);
});

test("a readable Solana link leaves the reference to the checkout unless one is given", () => {
  const plain = parseReadableLink(`to=solana:${SOL}&amount=5&currency=USDC&name=Shop`);
  assert.equal(plain.r.SOLANA, SOL);
  assert.equal(plain.f, undefined);
  const given = parseReadableLink(`to=sol:${SOL}&amount=0.1&currency=SOL&name=Shop&reference=${SOL}`);
  assert.equal(given.f, SOL);
  assert.equal(given.q, "0.1");
});

test("Solana Pay URIs carry the amount in coin units, the mint and the reference", () => {
  const uri = paymentUri({
    networkId: "SOLANA", address: SOL, amount: "25.50", decimals: 6, tokenAddress: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
    reference: SOL, label: "Ana's Ceramics", orderNumber: "CRT-4KTQ-9WHM",
  });
  const url = new URL(uri);
  assert.equal(url.protocol, "solana:");
  assert.equal(url.pathname, SOL);
  assert.equal(url.searchParams.get("amount"), "25.5");
  assert.equal(url.searchParams.get("spl-token"), "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
  assert.equal(url.searchParams.get("reference"), SOL);
  assert.equal(url.searchParams.get("label"), "Ana's Ceramics");
  assert.equal(new URL(paymentUri({ networkId: "SOLANA", address: SOL, amount: "0.000000001", decimals: 9 })).searchParams.get("amount"), "0.000000001");
});

test("the card option needs a Polygon payout address and a dollar or USDC amount", () => {
  const withPolygon = rich({ addresses: { POLYGON: EVM }, card: "c" });
  assert.equal(withPolygon.w, "c");
  assert.ok(acceptsCards(decodePayload(encodePayload(withPolygon))));
  assert.equal(acceptsCards(rich()), false);
  assert.throws(() => rich({ card: "m" }), /Add a Polygon address/);
  assert.throws(() => createPayload({ amountCoin: "0.01", coin: "ETH", label: "x", addresses: { POLYGON: EVM, ETHEREUM: EVM }, index: 0, chainEnv: "mainnet", card: "m" }), /dollars or USDC/);
  const forged = { ...withPolygon, r: { ETHEREUM: EVM } };
  assert.throws(() => decodePayload(encodePayload(forged)), /Add a Polygon address/);
  assert.throws(() => decodePayload(encodePayload({ ...withPolygon, w: "x" as "m" })), /seller covers fees/);
});

test("conversions stay on unless the seller turns them off, and the setting survives encoding", () => {
  const base = `to=tron:TJRabPrwbZy45sbavfcjinPJC18kjpRTv8&amount=20&name=Ana`;
  assert.equal(acceptsConversions(parseReadableLink(base)), true);
  const off = parseReadableLink(`${base}&swap=off`);
  assert.equal(off.y, 0);
  assert.equal(acceptsConversions(decodePayload(encodePayload(off))), false);
  assert.equal(acceptsConversions(rich({ conversions: false })), false);
  assert.equal(rich().y, undefined);
  assert.throws(() => parseReadableLink(`${base}&swap=maybe`), /swap must be on or off/);
  assert.throws(() => decodePayload(encodePayload({ ...rich(), y: 1 as unknown as 0 })), /conversion setting/);
});

test("a hand-written link turns cards on with card=seller or card=customer", () => {
  const base = `to=polygon:${EVM}&amount=20&name=Ana`;
  assert.equal(parseReadableLink(`${base}&card=seller`).w, "m");
  assert.equal(parseReadableLink(`${base}&card=customer`).w, "c");
  assert.equal(parseReadableLink(base).w, undefined);
  assert.throws(() => parseReadableLink(`${base}&card=maybe`), /seller .* or customer/);
  assert.throws(() => parseReadableLink(`to=base:${EVM}&amount=20&name=Ana&card=seller`), /Add a Polygon address/);
});
