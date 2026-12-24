import { buttonSnippet, embedSnippet } from "@critorino/core/embed";
import { createTranslator, formatLocale, resolveLocale } from "@critorino/core/i18n";
import { availableCoins, type PaymentPayload } from "@critorino/core/paylink";
import { emailSnippet, mailtoUrl, qrToSvg, receiptHtml, receiptPdf, safeFileName, type ReceiptData, type ReceiptOptions } from "@critorino/core/receipt";
import { orderSummary } from "@critorino/core/summary";

import { bindCopy } from "./copy.ts";
import { byId, closeMenus, copyText, download, toast } from "./dom.ts";
import { f, t } from "./page-language.ts";
import { qrMatrix, qrPng } from "./qr.ts";

export interface ShareResult {
  payload: PaymentPayload;
  url: string;
  data: ReceiptData;
  /** The invoice and the message speak the language of the link, or of this page when the link has none. */
  words: ReceiptOptions;
}

const QR_LIMIT = 2_000;

export function shareResult(payload: PaymentPayload, url: string): ShareResult {
  const language = resolveLocale(payload.g, [document.documentElement.lang]);
  const region = formatLocale(language, navigator.languages);
  const summary = orderSummary(payload, region);
  return {
    payload,
    url,
    words: { t: createTranslator(language), formatDate: (at) => new Date(at).toLocaleString(region, { dateStyle: "medium", timeStyle: "short" }) },
    data: {
      orderNumber: payload.o,
      label: payload.l,
      requested: summary.total,
      summary,
      coins: availableCoins(payload).map((entry) => entry.coin),
      coin: null,
      paymentUrl: url,
      expiresAt: payload.e,
    },
  };
}

function matrixFor(url: string): ReturnType<typeof qrMatrix> | null {
  if (url.length > QR_LIMIT) return null;
  try {
    return qrMatrix(url);
  } catch {
    return null;
  }
}

export function renderShare(result: ShareResult): void {
  const { payload, url, data } = result;
  byId("result-label").textContent = payload.t ? `${payload.l} · ${payload.t}` : payload.l;
  byId("result-amount").textContent = data.requested;
  byId("result-order").textContent = payload.o;
  byId("result-url").textContent = url;
  byId<HTMLAnchorElement>("result-open").href = url;
  byId<HTMLAnchorElement>("share-email").href = mailtoUrl(data, result.words);
  const matrix = matrixFor(url);
  const holder = byId("result-qr");
  if (matrix) {
    holder.innerHTML = qrToSvg(matrix, { size: 160 });
    holder.classList.remove("is-empty");
  } else {
    holder.textContent = t("Too long for a QR code. Share the link or the PDF.");
    holder.classList.add("is-empty");
  }
  for (const id of ["share-qr", "share-pdf"]) byId<HTMLButtonElement>(id).disabled = !matrix;
}

export function bindShare(current: () => ShareResult | null): void {
  const fileName = (extension: string): string => `${safeFileName(current()?.payload.o ?? "request")}.${extension}`;
  const act = (id: string, action: (result: ShareResult) => void): void => {
    byId(id).addEventListener("click", () => {
      closeMenus();
      const result = current();
      if (result) action(result);
    });
  };
  bindCopy(byId<HTMLButtonElement>("result-copy"), () => current()?.url ?? "", { done: t("Link copied."), failed: t("Copying failed.") });
  act("share-snippet", (result) => void copyText(emailSnippet(result.data, result.words)).then((ok) => toast(ok ? t("Email HTML copied.") : t("Copying failed."))));
  act("share-button", (result) => void copyText(buttonSnippet(result.url, f("Pay {amount}", { amount: result.data.requested }))).then((ok) => toast(ok ? t("Button code copied. Paste it into your page's HTML.") : t("Copying failed."))));
  act("share-embed", (result) => void copyText(embedSnippet(result.url, f("Payment to {name}", { name: result.payload.l }))).then((ok) => toast(ok ? t("Embed code copied. Paste it where the checkout should appear.") : t("Copying failed."))));
  act("share-qr", (result) => {
    const matrix = matrixFor(result.url);
    if (matrix) void qrPng(matrix).then((blob) => download(blob, fileName("png"), "image/png"));
  });
  act("share-pdf", (result) => {
    const matrix = matrixFor(result.url);
    if (matrix) download(receiptPdf(result.data, matrix, result.words), fileName("pdf"), "application/pdf");
  });
  act("share-html", (result) => download(receiptHtml(result.data, matrixFor(result.url), result.words), fileName("html"), "text/html"));
}
