import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

import { SHOP } from "../languages/es-shop.ts";
import { MESSAGES, PAGES, SCRIPTS } from "../languages/es.ts";
import { translateHtml } from "../languages/html.ts";
import { isName, LANGUAGES, translatePage } from "../languages/index.ts";
import { GUIDES } from "../site-guides.ts";
import { dictionaryEntries } from "../../../packages/core/src/i18n.ts";
import { findPhrase } from "../src/lib/phrases.ts";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (path: string): string => readFileSync(resolve(ROOT, path), "utf8").replace(/\r\n/g, "\n");
const all = (text: string, pattern: RegExp): string[] => (text.match(pattern) ?? []).sort();

test("every translation keeps the tags, values and numbers of its English", () => {
  for (const { code, pages, scripts, only } of LANGUAGES) {
    for (const [english, translated] of [pages, scripts, ...Object.values(only)].flatMap((texts) => Object.entries(texts))) {
      assert.deepEqual(all(translated, /<\/?\d+\/?>/g), all(english, /<\/?\d+\/?>/g), `${code}: ${english}`);
      assert.deepEqual([...new Set(all(translated, /\{\w+\}/g))], [...new Set(all(english, /\{\w+\}/g))], `${code}: ${english}`);
      assert.deepEqual(all(translated.replace(/<\/?\d+\/?>/g, ""), /\d[\d.,]*\d|\d/g), all(english.replace(/<\/?\d+\/?>/g, ""), /\d[\d.,]*\d|\d/g), `${code}: ${english}`);
      assert.ok(translated.trim() === translated && translated.length > 0, `${code}: ${english}`);
    }
  }
});

test("known mistranslations stay out", () => {
  const spanish = [PAGES, SCRIPTS, MESSAGES, SHOP].flatMap((texts) => Object.values(texts)).join("\n");
  assert.doesNotMatch(spanish, /\bcheques?\b|\blibre\b|encript|criptograf|\bficha\b|\bbarcos?\b|\bcartera\b|\busted\b/i);
});

/** Every text given to t() or f(), also where a condition picks one of two. */
function shownBy(files: readonly string[]): { source: string; used: Set<string> } {
  const source = files.map(read).join("\n");
  const used = new Set<string>();
  for (const [call] of source.matchAll(/\b[tf]\((?:[^"()]*\?\s*)?"(?:[^"\\]|\\.)*"(?:\s*:\s*"(?:[^"\\]|\\.)*")?/g)) for (const [, text] of call.matchAll(/"((?:[^"\\]|\\.)*)"/g)) used.add(JSON.parse(`"${text}"`) as string);
  return { source, used };
}

test("every text a translated page shows from its script has a translation, and none is left over", () => {
  const files = globSync("apps/web/src/{request,exchange,support,site,lib}/*.ts", { cwd: ROOT }).filter((file) => /page-language\.ts"/.test(read(file)));
  assert.ok(files.length >= 9, files.join(", "));
  const { source, used } = shownBy(files);
  assert.ok(used.size > 120, String(used.size));
  assert.deepEqual([...used].filter((text) => !(text in SCRIPTS)), []);
  assert.deepEqual(Object.keys(SCRIPTS).filter((text) => !source.includes(JSON.stringify(text)) && !["Item", "coins"].includes(text)), []);
  const shop = shownBy(globSync("apps/web/src/shop/*.ts", { cwd: ROOT }));
  assert.ok(shop.used.size > 250, String(shop.used.size));
  assert.deepEqual([...shop.used].filter((text) => !(text in SHOP) && !(text in SCRIPTS)), []);
  assert.deepEqual(Object.keys(SHOP).filter((text) => !shop.source.includes(JSON.stringify(text))), []);
});

test("the guides read the same on GitHub: no text starts right after a marker, and nothing says that the API is closed", () => {
  for (const name of globSync(["README.md", "docs/**/*.md", "apps/web/site/guides/**/*.md"], { cwd: ROOT })) {
    const shown = read(name);
    assert.doesNotMatch(shown, /^<!--\/?[a-z]+-->(?!<!--|$)/m, name);
    assert.doesNotMatch(shown, /<!--noapi-->/, name);
    assert.doesNotMatch(shown.replace(/<!--[\s\S]*?-->/g, ""), /in development|not open to the public|en desarrollo/i, name);
  }
});

test("a translated document has the sections, code, links and figures of its English", () => {
  const documents: Record<string, string> = { INTEGRATIONS: "docs/api/INTEGRATIONS.md", "OPEN-SOURCE": "docs/OPEN-SOURCE.md", TELEGRAM: "docs/TELEGRAM.md", TERMS: "docs/legal/TERMS.md", "ACCEPTABLE-USE": "docs/legal/ACCEPTABLE-USE.md", PRIVACY: "docs/legal/PRIVACY.md", "DATA-PROCESSING": "docs/legal/DATA-PROCESSING.md" };
  for (const { code } of LANGUAGES) {
    const pairs = [
      ...Object.entries(documents).map(([name, english]) => [name, english, `docs/${code}/${name}.md`] as const),
      ...GUIDES.map(({ slug }) => [slug, `apps/web/site/guides/${slug}.md`, `apps/web/site/guides/${code}/${slug}.md`] as const),
    ];
    for (const [name, english, other] of pairs) {
      const original = read(english);
      const translated = read(other);
      const label = `${code}/${name}`;
      assert.equal(all(translated, /^#{1,3} /gm).length, all(original, /^#{1,3} /gm).length, `${label}: headings`);
      assert.equal(all(translated, /^\|/gm).length, all(original, /^\|/gm).length, `${label}: table rows`);
      assert.deepEqual(all(translated, /`[^`\n]+`/g).filter((text) => /[/_=]|\.md|0x/.test(text)), all(original, /`[^`\n]+`/g).filter((text) => /[/_=]|\.md|0x/.test(text)), `${label}: inline code`);
      const links = (text: string): string[] => [...new Set(all(text, /\]\((?:https:\/)?\/(?!en\/)[^)]*\)/g))];
      assert.deepEqual(links(translated), links(original), `${label}: links`);
      const figures = (text: string): string[] => [...new Set(all(text.replace(/```[\s\S]*?```/g, ""), /\d+(?:-\d+)?%?/g))];
      assert.deepEqual(figures(translated), figures(original), `${label}: figures`);
      const blocks = (text: string): string[] => (text.match(/```[\s\S]*?```/g) ?? []).filter((block) => !/^```(?:prompt|message|mensaje)\n/.test(block)).map((block) => block.replace(/>(?:Pay|Paga|Pagar) [^<]*</g, "><"));
      assert.deepEqual(blocks(translated), blocks(original), `${label}: code blocks`);
    }
  }
});

test("sentences are translated whole, with their inner tags wherever the language puts them", () => {
  const texts: Record<string, string> = { "See the <1>terms</1> first.": "Primero lee los <1>términos</1>.", "Buy": "Comprar", "A photo": "Una foto" };
  const { html, missing } = translateHtml('<p>\n  See the\n  <a href="/terms" class="x">terms</a> first.\n</p><a><i class="icon"></i> Buy</a><img alt="A photo" src="a.png"><script>var Buy = "Buy";</script><p>New text</p>', (unit) => texts[unit] ?? null);
  assert.equal(html, '<p>\n  Primero lee los <a href="/terms" class="x">términos</a>.\n</p><a><i class="icon"></i> Comprar</a><img alt="Una foto" src="a.png"><script>var Buy = "Buy";</script><p>New text</p>');
  assert.deepEqual(missing, ["New text"]);
  assert.throws(() => translateHtml("<p>a <b>bold</b> word</p>", () => "una palabra"), /leaves out a tag/);
  assert.throws(() => translateHtml("<p>word</p>", () => "<1>palabra</1>"), /does not have/);
  assert.throws(() => translateHtml("<p><b>word</p>", () => null), /Unbalanced/);
});

test("a page keeps its language in links, and points search engines at itself", () => {
  const page = '<!doctype html><html lang="en"><head><title>Buy</title><link rel="canonical" href="https://x.test/buy" /></head><body><a class="lang-link" href="/es/buy" hreflang="es" lang="es">ES</a><a href="/buy#a">Buy</a><a href="/developers">Buy</a><a href="/en/terms">Buy</a></body></html>';
  const { html, missing } = translatePage(page, LANGUAGES[0]!, { path: "/buy", translated: ["/", "/buy", "/terms"], siteUrl: "https://x.test" });
  assert.deepEqual(missing, []);
  assert.match(html, /<html lang="es">/);
  assert.match(html, /canonical" href="https:\/\/x\.test\/es\/buy"/);
  assert.match(html, /class="lang-link" href="\/buy" hreflang="en"/);
  assert.match(html, /<a href="\/es\/buy#a">Comprar<\/a><a href="\/developers">Comprar<\/a><a href="\/terms">/);
  assert.match(html, /<script type="application\/json" id="page-texts">\{/);
});

test("messages made with values are recognised, and names are not translated", () => {
  const texts = { ...SCRIPTS, ...MESSAGES };
  assert.equal(findPhrase(texts, "The minimum card purchase is 10 USD."), "La compra mínima con tarjeta es de 10 USD.");
  assert.equal(findPhrase(texts, "USDC amounts can have at most 6 decimals."), "Los montos en USDC llevan como máximo 6 decimales.");
  assert.equal(findPhrase(texts, "Something nobody wrote."), null);
  assert.equal(findPhrase(PAGES, "Read Integrations"), "Leer Integraciones");
  assert.equal(findPhrase(PAGES, "Read a guide nobody listed"), null);
  assert.ok(isName("<1>USDC</1> Base") && isName("20 KB") && isName("/docs/links.md") && !isName("Buy"));
});

test("every guide names its sources with the day they were read, and keeps the facts people decide on", () => {
  const day = (date: string, locale: string): string => new Date(`${date}T12:00:00Z`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric" });
  for (const guide of GUIDES) {
    for (const [code, locale, folder] of [["en", "en-GB", ""], ["es", "es-CO", "es/"]] as const) {
      const text = read(`apps/web/site/guides/${folder}${guide.slug}.md`);
      const label = `${code}/${guide.slug}`;
      const { title, description } = guide[code];
      assert.ok(title.length <= 75 && description.length <= 175, `${label}: ${title.length} and ${description.length} characters`);
      if (/^## (?:Sources|Fuentes)$/m.test(text)) assert.ok(text.replace(/\s+/g, " ").includes(day(guide.checked, locale)), `${label}: the date of its sources`);
      else assert.doesNotMatch(text.replace(/https:\/\/(?:www\.bankrate\.com|github\.com\/critorino)\S*/g, ""), /https:\/\//, `${label}: outside facts need a Sources section`);
      const card = code === "en" ? /\bcards?\b/i : /\btarjetas?\b/i;
      const identity = code === "en" ? /\bID\b/ : /identificaci[oó]n|identidad/;
      if (card.test(text)) assert.match(text, identity, `${label}: a page that mentions cards says who may be asked for ID`);
    }
  }
});

test("every text a customer can meet while paying has a translation", () => {
  const html = read("apps/web/pay.html");
  const used = new Map<string, string>();
  const add = (text: string | undefined, where: string): void => {
    const clean = (text ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
    if (/\p{L}{2}/u.test(clean) && !isName(clean)) used.set(clean, where);
  };
  for (const [, , text] of html.matchAll(/<(\w+)[^>]*\sdata-t(?=[\s>])[^>]*>([^<]*)</g)) add(text, "pay.html");
  for (const [, label] of html.matchAll(/data-t-label="([^"]+)"/g)) add(label, "pay.html");
  for (const file of [...globSync("apps/web/src/{checkout,item}/*.ts", { cwd: ROOT }), "packages/core/src/receipt.ts"]) {
    const source = read(file);
    const literals = (code: string): void => { for (const [literal] of code.matchAll(/"(?:[^"\\]|\\.)*"/g)) add(JSON.parse(literal) as string, file); };
    for (const [, first, second] of source.matchAll(/\b(?:[tf]|say)\((?:t,\s*)?(?:[^"()]*\?\s*)?("(?:[^"\\]|\\.)*")(?:\s*:\s*("(?:[^"\\]|\\.)*"))?/g)) literals(`${first} ${second ?? ""}`);
    for (const [, message] of source.matchAll(/new WalletError\(\s*("(?:[^"\\]|\\.)*")/g)) literals(message ?? "");
    for (const [, text] of source.matchAll(/\b(?:title|body): ("(?:[^"\\]|\\.)*")/g)) literals(text ?? "");
  }
  for (const [, label] of read("packages/core/src/summary.ts").matchAll(/\["\w", "([^"]+)"\]/g)) add(label, "summary.ts");
  assert.ok(used.has("Shipping") && used.size > 130, String(used.size));
  for (const { code } of LANGUAGES) {
    const known = new Set(dictionaryEntries(code as "es").map(([english]) => english));
    assert.deepEqual([...used].filter(([text]) => !known.has(text)).map(([text, where]) => `${where}: ${text}`), [], code);
  }
});
