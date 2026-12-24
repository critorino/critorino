import assert from "node:assert/strict";
import { test } from "node:test";

import { createTranslator } from "../src/i18n.ts";
import { emailSnippet, mailtoUrl, qrToSvg, receiptHtml, receiptPdf, wrapText, type ReceiptData } from "../src/receipt.ts";

const DATA: ReceiptData = {
  orderNumber: "CRT-4KTQ-9WHM",
  label: "Ana's Ceramics",
  requested: "$49.99",
  coins: ["USDC"],
  coin: "USDC",
  amount: "50.02",
  networkLabel: "Base",
  address: "0x927FcC1d1860E22448E7031cd74D47695178eADA",
  tokenAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  paymentUrl: "https://pay.example.com/pay#abc",
  expiresAt: null,
};
const LINK_ONLY: ReceiptData = { ...DATA, coin: null, address: null, coins: ["BTC", "USDT"] };
const MATRIX = { size: 3, data: Uint8Array.from([1, 0, 1, 0, 1, 0, 1, 0, 1]) };
const body = (url: string): string => decodeURIComponent(url.split("body=")[1] ?? "");
const pdfText = (bytes: Uint8Array): string => String.fromCharCode(...bytes);

test("the receipt states the coin, the network and the exact amount", () => {
  const html = receiptHtml(DATA, MATRIX);
  for (const needle of ["Send exactly", "50.02", "USDC", "Base", DATA.address ?? "", DATA.orderNumber]) assert.ok(html.includes(needle), needle);
});

test("the receipt carries the wrong-network warning", () => {
  const html = receiptHtml(DATA, MATRIX);
  assert.match(html, /Send USDC on Base only/);
  assert.match(html, /cannot be recovered/);
});

test("the receipt references no remote asset and runs no script", () => {
  const html = receiptHtml(DATA, MATRIX);
  assert.ok(!/<script/i.test(html));
  assert.ok(!/https?:\/\/(?!pay\.example\.com)/.test(html.replace(/xmlns="[^"]*"/g, "")));
  assert.match(html, /Content-Security-Policy/);
});

test("a hostile label cannot inject markup", () => {
  const html = receiptHtml({ ...DATA, label: "<script>alert(1)</script>" }, MATRIX);
  assert.ok(!html.includes("<script>alert(1)</script>"));
  assert.ok(html.includes("&lt;script&gt;"));
});

test("a non-web payment link is never turned into a button", () => {
  const hostile = { ...DATA, paymentUrl: "javascript:alert(1)" };
  assert.ok(!receiptHtml(hostile, MATRIX).includes("javascript:"));
  assert.ok(!emailSnippet(hostile).includes("javascript:"));
  assert.ok(!body(mailtoUrl(hostile)).includes("javascript:"));
});

test("a link-only receipt lists the coins this link accepts, not a fixed menu", () => {
  const html = receiptHtml(LINK_ONLY, MATRIX);
  assert.ok(html.includes("Pay with"));
  assert.ok(html.includes("BTC &middot; USDT"));
  assert.ok(!html.includes("ETH"));
  assert.ok(!html.includes("Send exactly"));
});

test("the receipt can be printed in the customer's language without touching identifiers", () => {
  const html = receiptHtml(LINK_ONLY, MATRIX, { t: createTranslator("es") });
  assert.ok(html.includes("Solicitud de pago"));
  assert.ok(html.includes("Pague con"));
  assert.ok(html.includes("BTC &middot; USDT"));
  assert.ok(html.includes("CRT-4KTQ-9WHM"));
});

test("the email snippet uses inline styles, a table, and no image", () => {
  const snippet = emailSnippet(DATA);
  assert.ok(!/<style/i.test(snippet));
  assert.match(snippet, /<table/);
  assert.ok(!/<img/i.test(snippet));
  for (const needle of ["CRT-4KTQ-9WHM", "$49.99", "Ana&#39;s Ceramics", DATA.paymentUrl ?? ""]) assert.ok(snippet.includes(needle), needle);
});

test("an unpinned email snippet lists the coins instead of an empty address", () => {
  const snippet = emailSnippet(LINK_ONLY);
  assert.ok(snippet.includes("BTC · USDT"));
  assert.ok(!snippet.includes("Send to"));
});

test("QR modules become squares at exact integer coordinates", () => {
  const svg = qrToSvg(MATRIX, { size: 100, quiet: 1 });
  assert.match(svg, /viewBox="0 0 5 5"/);
  assert.equal((svg.match(/M\d+ \d+h1v1h-1z/g) ?? []).length, 5);
});

test("the mailto body is plain text with percent-encoded spaces", () => {
  const url = mailtoUrl(DATA);
  assert.ok(!url.includes("+"));
  assert.ok(!/<[a-z]/i.test(body(url)));
  for (const needle of ["CRT-4KTQ-9WHM", "$49.99", "50.02 USDC", "Base", DATA.address ?? ""]) assert.ok(body(url).includes(needle), needle);
});

test("an unpinned mailto offers the link rather than inventing an address", () => {
  const text = body(mailtoUrl(LINK_ONLY));
  assert.ok(!text.includes("Send to this address"));
  assert.ok(text.includes(DATA.paymentUrl ?? ""));
});

test("a recipient can be pre-filled or left blank", () => {
  assert.match(mailtoUrl(DATA, { to: "buyer@example.com" }), /^mailto:buyer%40example\.com\?/);
  assert.match(mailtoUrl(DATA), /^mailto:\?/);
});

test("the PDF is structurally valid: byte offsets in the xref match the objects", () => {
  const text = pdfText(receiptPdf({ ...DATA, label: "Café Ñandú" }, MATRIX));
  assert.ok(text.startsWith("%PDF-1.4"));
  const xref = text.slice(text.lastIndexOf("xref\n"));
  const offsets = [...xref.matchAll(/^(\d{10}) 00000 n $/gm)].map((match) => Number(match[1]));
  offsets.forEach((offset, index) => assert.ok(text.startsWith(`${index + 1} 0 obj`, offset), `object ${index + 1}`));
  const startxref = Number(/startxref\n(\d+)/.exec(text)?.[1]);
  assert.ok(text.startsWith("xref", startxref));
});

test("Latin-1 text is written one byte per character", () => {
  const bytes = receiptPdf({ ...DATA, label: "Café" }, MATRIX);
  assert.ok(pdfText(bytes).includes("(Café)"));
});

test("PDF string delimiters in a label cannot break the document", () => {
  assert.ok(pdfText(receiptPdf({ ...DATA, label: "Shop (Main) \\ Co" }, MATRIX)).includes("(Shop \\(Main\\) \\\\ Co)"));
});

test("a long receipt grows the page instead of running off the bottom", () => {
  const long = { ...DATA, paymentUrl: `https://pay.example.com/pay#${"a".repeat(1500)}` };
  const text = pdfText(receiptPdf(long, MATRIX));
  const height = Number(/MediaBox \[0 0 420 (\d+)\]/.exec(text)?.[1]);
  assert.ok(height > 620);
  const lowest = Math.min(...[...text.matchAll(/Td \(|(-?\d+(?:\.\d+)?) Td/g)].map((match) => Number(match[1] ?? Infinity)));
  assert.ok(lowest >= 0);
});

test("the payment link in the PDF is tappable", () => {
  assert.match(pdfText(receiptPdf(DATA, MATRIX)), /\/S \/URI \/URI \(https:\/\/pay\.example\.com\/pay#abc\)/);
});

test("long unbroken values are chopped, words are wrapped", () => {
  assert.deepEqual(wrapText("abcdefghij", 4), ["abcd", "efgh", "ij"]);
  assert.deepEqual(wrapText("one two three", 7), ["one two", "three"]);
});

test("the invoice, the email and the message all speak the customer's language", () => {
  const t = createTranslator("es");
  const data = { ...DATA, summary: { title: "Dos tazas", lines: [{ name: "Taza", quantity: 2, unit: "US$ 20,00", total: "US$ 40,00" }], adjustments: [{ label: "Shipping", amount: "US$ 5,00" }] } } as unknown as ReceiptData;
  const english = /\b(?:Payment|request|Order|Shipping|Total:? due|Send|only|wallet|Hello|Amount|Network|Open|Pay)\b/;
  const pdf = [...pdfText(receiptPdf(data, MATRIX, { t })).matchAll(/\((.*?)\) Tj/g)].map((match) => match[1]).join(" ");
  const visible = (html: string): string => html.replace(/<style[\s\S]*?<\/style>|<svg[\s\S]*?<\/svg>|<[^>]+>/g, " ");
  for (const [name, text] of [["pdf", pdf], ["page", visible(receiptHtml(data, MATRIX, { t }))], ["email", visible(emailSnippet(data, { t }))], ["message", decodeURIComponent(mailtoUrl(data, { t }).split("?")[1] ?? "").replace(/^subject=|&body=/g, " ")]] as const) {
    assert.match(text, /Env[ií]/, name);
    assert.doesNotMatch(text.replace(/https?:\S+/g, ""), english, name);
  }
});
