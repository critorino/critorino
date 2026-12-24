import { formatLocale, normaliseLocale } from "@critorino/core/i18n";

import { fill, findPhrase, type Phrases } from "./phrases.ts";

/* A translated page carries its own texts (apps/web/languages). English pages carry none. */
const holder = document.getElementById("page-texts");
const texts = holder ? (JSON.parse(holder.textContent ?? "{}") as Phrases) : null;

const pageLanguage = texts ? normaliseLocale(document.documentElement.lang) : null;
/** How dates are written: the reader's country on a translated page, the browser's own way on an English one. */
export const pageLocale: string | undefined = pageLanguage ? formatLocale(pageLanguage, navigator.languages) : undefined;
/** How amounts are written. */
export const moneyLocale: string = pageLocale ?? "en-US";
export const t = (text: string): string => texts?.[text] ?? text;
export const f = (text: string, values: Readonly<Record<string, string | number>>): string => fill(t(text), values);

export function explain(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return (texts && findPhrase(texts, message)) ?? message;
}
