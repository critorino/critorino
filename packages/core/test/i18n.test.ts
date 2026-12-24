import assert from "node:assert/strict";
import { test } from "node:test";

import { createTranslator, dictionaryEntries, formatLocale, normaliseLocale, resolveLocale } from "../src/i18n.ts";

const IDENTIFIERS = /\b(BTC|ETH|USDC|USDT|TRX|Bitcoin|Ethereum|Base|Arbitrum|Polygon|TRON|0x[0-9a-f]{4,}|bc1|tb1)\b/i;

test("a language with no dictionary renders English", () => {
  assert.equal(createTranslator(resolveLocale("de")).call(null, "Send exactly"), "Send exactly");
});

test("a string with no entry renders its English, never a key", () => {
  assert.equal(createTranslator("es")("A sentence nobody has translated yet"), "A sentence nobody has translated yet");
});

test("Spanish strings translate", () => {
  assert.equal(createTranslator("es")("Send exactly"), "Envíe exactamente");
});

test("the link's language wins over the browser's, and the browser's over English", () => {
  assert.equal(resolveLocale("es-CO", ["en-US"]), "es");
  assert.equal(resolveLocale(null, ["en-US", "es-MX"]), "es");
  assert.equal(resolveLocale(undefined, ["fr"]), "en");
});

test("locale tags normalise to a supported base language or nothing", () => {
  assert.equal(normaliseLocale("ES_mx"), "es");
  assert.equal(normaliseLocale(""), null);
  assert.equal(normaliseLocale("pt-BR"), null);
});

test("no dictionary entry can translate an identifier", () => {
  for (const [source, translated] of dictionaryEntries("es")) {
    const sourceIds = source.match(new RegExp(IDENTIFIERS, "gi")) ?? [];
    const translatedIds = translated.match(new RegExp(IDENTIFIERS, "gi")) ?? [];
    assert.deepEqual(translatedIds.sort(), sourceIds.sort(), `identifiers changed in: ${source}`);
  }
});

test("every key is a real sentence or label, not a code", () => {
  for (const [source] of dictionaryEntries("es")) {
    assert.ok(!/^[a-z0-9_.-]+$/.test(source) || /\s/.test(source), `looks like a key: ${source}`);
  }
});

test("every translation keeps the placeholders of its English source", () => {
  for (const [english, spanish] of dictionaryEntries("es")) {
    const wanted = (english.match(/\{\w+\}/g) ?? []).sort();
    const found = (spanish.match(/\{\w+\}/g) ?? []).sort();
    assert.deepEqual(found, wanted, english);
  }
});

test("amounts follow the customer's country, and never use a bare dollar sign in Spanish", () => {
  const dollars = (languages: string[]): string => new Intl.NumberFormat(formatLocale("es", languages), { style: "currency", currency: "USD" }).format(1284.5).replace(/\s/g, " ");
  assert.equal(formatLocale("en", ["es-CO"]), "en-US");
  assert.equal(formatLocale("es", ["en-US", "es-CO", "es"]), "es-CO");
  assert.equal(formatLocale("es", ["es"]), "es-419");
  assert.equal(formatLocale("es", ["pt-BR"]), "es-419");
  for (const tag of ["es-CO", "es-AR", "es-MX", "es-CL", "es-PE", "es-UY", "es"]) assert.match(dollars([tag]), /US\$|USD/, tag);
});
