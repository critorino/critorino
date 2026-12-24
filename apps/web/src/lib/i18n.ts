import { createTranslator, formatLocale, resolveLocale, type Locale, type Translate } from "@critorino/core/i18n";

export type Format = (text: string, values?: Record<string, string | number>) => string;

export interface Language {
  locale: Locale;
  /** For amounts and dates, as in es-CO. */
  region: string;
  t: Translate;
  f: Format;
}

export function language(payloadLocale: unknown = null): Language {
  const preferred = navigator.languages ?? [navigator.language];
  const locale = resolveLocale(payloadLocale, preferred);
  const t = createTranslator(locale);
  const f: Format = (text, values = {}) =>
    t(text).replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
  document.documentElement.lang = locale;
  return { locale, region: formatLocale(locale, preferred), t, f };
}

export function applyStaticText(root: ParentNode, t: Translate): void {
  root.querySelectorAll<HTMLElement>("[data-t]").forEach((element) => {
    const source = element.dataset["tSource"] ?? element.textContent?.trim() ?? "";
    element.dataset["tSource"] = source;
    const glyph = element.querySelector(":scope > svg");
    element.textContent = t(source);
    if (glyph) element.prepend(glyph);
  });
  root.querySelectorAll<HTMLElement>("[data-t-label]").forEach((element) => {
    const source = element.dataset["tLabel"] ?? "";
    element.setAttribute("aria-label", t(source));
  });
}
