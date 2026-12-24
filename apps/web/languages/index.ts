import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { findPhrase, type Phrases } from "../src/lib/phrases.ts";
import { SHOP } from "./es-shop.ts";
import * as es from "./es.ts";
import { translateHtml, type Lookup } from "./html.ts";
import { GUIDE_PHRASES } from "../site-guides.ts";

export interface Language {
  code: string;
  name: string;
  short: string;
  regions: readonly string[];
  pages: Phrases;
  scripts: Phrases;
  /** Script texts that only one page needs, so the others stay light. */
  only: Readonly<Record<string, Phrases>>;
}

/* Adding a language: one file like es.ts, documents in docs/<code>/, and an entry here.
   "regions" tell search engines which countries the one page serves. */
export const LANGUAGES: readonly Language[] = [
  { code: "es", name: "Español", short: "ES", regions: ["es", "es-CO", "es-MX", "es-AR", "es-PE", "es-CL", "es-UY"], pages: { ...es.PAGES, ...GUIDE_PHRASES }, scripts: { ...es.SCRIPTS, ...es.MESSAGES }, only: { "/shop": SHOP } },
];

const NAMES = new Set("BTC ETH BNB SOL USDC USDT XMR LTC USD COP Bitcoin Ethereum Base Arbitrum Polygon TRON Solana Monero Smart Chain Windows Linux Android Shopify WooCommerce Critorino llms txt INV KB MB CRT https".split(" "));
const FILE = /^\/?[\w./-]+\.(?:md|txt|exe|apk|deb|json|tar\.gz)$/;

export function isName(unit: string): boolean {
  const text = unit.replace(/<\/?\d+\/?>|&\w+;/g, " ").trim();
  return FILE.test(text) || (text.match(/\p{L}+/gu) ?? []).every((word) => NAMES.has(word));
}

export interface PageOptions {
  /** Path of the English page, as in /buy. */
  path: string;
  /** Paths that exist in the language, so links stay in it. */
  translated: readonly string[];
  siteUrl: string;
  /** Texts already in the language, from its own documents. */
  own?: readonly string[];
}

const prefixed = (code: string, path: string): string => (path === "/" ? `/${code}/` : `/${code}${path}`);
const homeOf = (path: string): string => (path === "/" ? "/" : path);

export function alternates(siteUrl: string, path: string): string {
  if (!siteUrl) return "";
  const tag = (language: string, href: string): string => `<link rel="alternate" hreflang="${language}" href="${href}" />`;
  return [
    tag("en", `${siteUrl}${homeOf(path)}`),
    ...LANGUAGES.flatMap(({ code, regions }) => regions.map((region) => tag(region, `${siteUrl}${prefixed(code, path)}`))),
    tag("x-default", `${siteUrl}${homeOf(path)}`),
  ].join("\n  ");
}

export function languageLink(from: Language | null, path: string, exists: boolean): string {
  const to = from ? { href: homeOf(path), code: "en", name: "English", short: "EN" } : { href: prefixed(LANGUAGES[0]!.code, exists ? path : "/"), ...LANGUAGES[0]! };
  return `<a class="lang-link" href="${to.href}" hreflang="${to.code}" lang="${to.code}" aria-label="${to.name}">${to.short}</a>`;
}

const keepLanguage = (html: string, code: string, translated: readonly string[]): string => html
  .replace(/href="(\/[^"#?]*)([#?][^"]*)?"/g, (whole, path: string, rest = "") => {
    if (path.startsWith("/en/")) return `href="${path.slice(3)}${rest}"`;
    return translated.includes(path) ? `href="${prefixed(code, path)}${rest}"` : whole;
  });

export function translatePage(html: string, language: Language, options: PageOptions): { html: string; missing: string[] } {
  const { path, translated, siteUrl } = options;
  const own = new Set(options.own ?? []);
  const lookup: Lookup = (unit) => findPhrase(language.pages, unit) ?? (isName(unit) || own.has(unit) ? unit : null);
  const missing = new Set<string>();
  const say = (text: string): string => {
    const result = translateHtml(`<p>${text}</p>`, lookup);
    result.missing.forEach((unit) => missing.add(unit));
    return result.html.slice(3, -4);
  };
  const ownDocument = (open: string): boolean => /\sdata-own\b|\slang="/.test(open) && !/^<html/.test(open);
  const page = translateHtml(html, lookup, ownDocument);
  page.missing.forEach((unit) => missing.add(unit));

  let result = page.html
    .replace(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/, (_whole, source: string) => {
      const data = JSON.parse(source) as { "@graph": Record<string, any>[] };
      const here = (url: string): string => {
        const to = url.startsWith(siteUrl) ? url.slice(siteUrl.length) : "";
        return translated.includes(to) ? `${siteUrl}${prefixed(language.code, to)}` : url;
      };
      data["@graph"] = data["@graph"].filter((node) => node["@type"] !== "WebSite");
      for (const node of data["@graph"]) {
        if (node["@type"] !== "BreadcrumbList" && node["@type"] !== "Organization") node["inLanguage"] = language.code;
        if (node["@type"] === "WebApplication") Object.assign(node, { name: say(node["name"] as string), url: here(node["url"] as string) });
        for (const crumb of (node["itemListElement"] ?? []) as { name: string; item: string }[]) Object.assign(crumb, { name: say(crumb.name), item: here(crumb.item) });
        if (node["description"]) node["description"] = say(node["description"] as string);
        for (const question of (node["mainEntity"] ?? []) as { name: string; acceptedAnswer: { text: string } }[]) {
          question.name = say(question.name);
          question.acceptedAnswer.text = keepLanguage(say(question.acceptedAnswer.text), language.code, translated);
        }
      }
      return `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, "\\u003c")}</script>`;
    })
    .replace(/<html lang="en"/, `<html lang="${language.code}"`)
    .replace(/<a class="lang-link"[^>]*>[^<]*<\/a>/g, languageLink(language, path, true))
    .replace("</body>", `  <script type="application/json" id="page-texts">${JSON.stringify({ ...language.scripts, ...language.only[path] }).replace(/</g, "\\u003c")}</script>\n</body>`);
  result = keepLanguage(result, language.code, translated).replace(new RegExp(`(<a class="lang-link" href=")/${language.code}(/[^"]*")`, "g"), "$1$2");
  if (siteUrl) {
    result = result
      .replace(/(<link rel="canonical" href=")[^"]*"/, `$1${siteUrl}${prefixed(language.code, path)}"`)
      .replace(/(<meta property="og:url" content=")[^"]*"/, `$1${siteUrl}${prefixed(language.code, path)}"`);
  }
  return { html: result, missing: [...missing] };
}

/** Writes each built page again in every language, under /<code>/. Returns the texts with no translation. */
export function writeLanguages(out: string, siteUrl: string, pages: readonly { path: string; file: string; own?: Record<string, { file: string; texts: readonly string[] }> }[]): string[] {
  const missing: string[] = [];
  const translated = pages.map((page) => page.path);
  for (const { path, file, own } of pages) {
    const english = readFileSync(join(out, file), "utf8");
    for (const language of LANGUAGES) {
      const document = own?.[language.code];
      const source = document ? readFileSync(join(out, document.file), "utf8") : english;
      const result = translatePage(source, language, { path, translated, siteUrl, own: document?.texts ?? [] });
      missing.push(...result.missing.map((unit) => `${language.code} ${path}: ${unit}`));
      const target = join(out, language.code, file);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, result.html);
    }
  }
  return missing;
}
