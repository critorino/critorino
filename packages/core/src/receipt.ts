import type { Translate } from "./i18n.ts";
import type { OrderSummary } from "./summary.ts";

export interface QrMatrix {
  size: number;
  data: ArrayLike<number | boolean>;
}

export interface ReceiptData {
  orderNumber: string;
  label: string;
  requested: string;
  summary?: Pick<OrderSummary, "title" | "note" | "lines" | "adjustments"> | null;
  coins: string[];
  coin?: string | null;
  amount?: string | null;
  networkLabel?: string | null;
  address?: string | null;
  tokenAddress?: string | null;
  paymentUrl?: string | null;
  expiresAt?: number | null;
}

export interface ReceiptOptions {
  t?: Translate;
  formatDate?: (epochMs: number) => string;
}

const PDF_WIDTH = 420;
const PDF_HEIGHT = 620;
const SAFE_PROTOCOLS = new Set(["http:", "https:"]);
const NEVER_ASKED = "Coin payments go straight to the seller's wallet. Nobody will ever ask you for a recovery phrase or a private key.";
const identity: Translate = (text) => text;
const defaultDate = (epochMs: number): string => new Date(epochMs).toLocaleString();
const say = (t: Translate, text: string, values: Readonly<Record<string, string>>): string => t(text).replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);

export function escapeHtml(value: unknown): string {
  return String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

export function safeFileName(text: string): string {
  return (text || "payment").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "payment";
}

export function safePaymentUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return SAFE_PROTOCOLS.has(new URL(url).protocol) ? url : null;
  } catch {
    return null;
  }
}

function summaryHtml(data: ReceiptData, t: Translate): string {
  const summary = data.summary;
  if (!summary) return "";
  const title = summary.title ? `<p class="title">${escapeHtml(summary.title)}</p>` : "";
  const rows = [
    ...summary.lines.map((line) => `<tr><td>${escapeHtml(line.name)}${line.quantity > 1 ? ` <span class="qty">&times; ${line.quantity}</span>` : ""}</td><td class="num">${escapeHtml(line.total)}</td></tr>`),
    ...summary.adjustments.map((entry) => `<tr><td>${escapeHtml(t(entry.label))}</td><td class="num">${escapeHtml(entry.amount)}</td></tr>`),
  ].join("");
  const table = rows ? `<table class="items">${rows}<tr class="total"><td>${escapeHtml(t("Total"))}</td><td class="num">${escapeHtml(data.requested)}</td></tr></table>` : "";
  const note = summary.note ? `<p class="note">${escapeHtml(summary.note).replace(/\n/g, "<br />")}</p>` : "";
  return title + table + note;
}

function summaryTextLines(data: ReceiptData, t: Translate): string[] {
  const summary = data.summary;
  if (!summary) return [];
  const lines: string[] = [];
  if (summary.title) lines.push(summary.title);
  for (const line of summary.lines) lines.push(`${line.quantity > 1 ? `${line.quantity} x ` : ""}${line.name}: ${line.total}`);
  for (const entry of summary.adjustments) lines.push(`${t(entry.label)}: ${entry.amount}`);
  if (summary.lines.length) lines.push(`${t("Total")}: ${data.requested}`);
  if (summary.note) lines.push("", summary.note);
  return lines;
}

function isLinkOnly(data: ReceiptData): boolean {
  return !data.coin || !data.address;
}

export function guardrailText(data: ReceiptData, t: Translate = identity): string {
  if (isLinkOnly(data)) {
    return t("Open the link or scan the code to pay. You choose the coin and network there, and the page shows the exact amount and the address to send it to.");
  }
  const values = { coin: data.coin ?? "", network: data.networkLabel ?? "", token: data.tokenAddress ?? "" };
  return data.tokenAddress
    ? say(t, "Send {coin} on {network} only, to the address above. This address expects the {coin} token at {token}. A different token, or {coin} sent on any other network, will not arrive and usually cannot be recovered.", values)
    : say(t, "Send {coin} on {network} only, to the address above. {coin} sent on any other network will not arrive and usually cannot be recovered.", values);
}

export function qrToSvg(matrix: QrMatrix, { size: pixels = 220, quiet = 4 }: { size?: number; quiet?: number } = {}): string {
  const span = matrix.size + quiet * 2;
  let path = "";
  for (let row = 0; row < matrix.size; row += 1) {
    for (let column = 0; column < matrix.size; column += 1) {
      if (matrix.data[row * matrix.size + column]) path += `M${column + quiet} ${row + quiet}h1v1h-1z`;
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${span} ${span}" width="${pixels}" height="${pixels}" shape-rendering="crispEdges">`
    + `<rect width="${span}" height="${span}" fill="#ffffff"/><path d="${path}" fill="#141713"/></svg>`;
}

export function receiptHtml(data: ReceiptData, matrix: QrMatrix | null, { t = identity, formatDate = defaultDate }: ReceiptOptions = {}): string {
  const linkOnly = isLinkOnly(data);
  const url = safePaymentUrl(data.paymentUrl);
  const expiry = data.expiresAt ? `<tr><th>${escapeHtml(t("Pay before"))}</th><td>${escapeHtml(formatDate(data.expiresAt))}</td></tr>` : "";
  const amountBlock = linkOnly
    ? `<div class="amount"><small>${escapeHtml(t("Pay with"))}</small>${data.coins.map(escapeHtml).join(" &middot; ")}</div>`
    : `<div class="amount"><small>${escapeHtml(t("Send exactly this amount"))}</small>${escapeHtml(data.amount)} ${escapeHtml(data.coin)}</div>`;
  const details = linkOnly ? "" : `
      <tr><th>${escapeHtml(t("Network"))}</th><td>${escapeHtml(data.networkLabel)}</td></tr>
      <tr><th>${escapeHtml(t("Send to"))}</th><td>${escapeHtml(data.address)}</td></tr>
      ${data.tokenAddress ? `<tr><th>${escapeHtml(t("Token contract"))}</th><td>${escapeHtml(data.tokenAddress)}</td></tr>` : ""}`;
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:" />
<title>${escapeHtml(data.orderNumber)} - ${escapeHtml(t("Payment request"))}</title>
<style>
  body { margin:0; padding:28px 18px 56px; font-family:system-ui,sans-serif; color:#172018; background:#fffffb; }
  .sheet { max-width:520px; margin:0 auto; padding:28px 26px; border:1px solid #e2e6dd; border-radius:18px; background:#fff; }
  .brand { margin-bottom:22px; font-weight:700; }
  h1 { margin:0; font-size:34px; letter-spacing:-.02em; }
  .label { margin:0 0 8px; color:#5c6659; font-size:14px; font-weight:600; }
  .ref { margin:8px 0 0; color:#6b7468; font-size:12px; font-family:ui-monospace,monospace; }
  .head { padding-bottom:20px; border-bottom:1px solid #e2e6dd; text-align:center; }
  .amount { margin:22px 0 6px; padding:15px; border:1px solid #e2e6dd; border-radius:12px; font:500 19px ui-monospace,monospace; text-align:center; overflow-wrap:anywhere; }
  .amount small { display:block; margin-bottom:5px; color:#6b7468; font:400 11px system-ui,sans-serif; }
  .qr { margin:18px 0 8px; text-align:center; }
  .qr svg { max-width:100%; height:auto; }
  .qr-hint { margin:0 0 6px; color:#6b7468; font-size:11px; text-align:center; }
  table { width:100%; margin-top:14px; border-collapse:collapse; font-size:12px; }
  th { width:110px; padding:8px 0; color:#6b7468; font-weight:600; text-align:left; vertical-align:top; }
  td { padding:8px 0; overflow-wrap:anywhere; font-family:ui-monospace,monospace; }
  .warn { margin-top:20px; padding:14px 16px; border:1px solid #f0d3c6; border-left:3px solid #bd623f; border-radius:10px; color:#7a3f27; font-size:12px; line-height:1.6; }
  .foot { margin-top:22px; padding-top:16px; border-top:1px solid #e2e6dd; color:#6b7468; font-size:11px; line-height:1.6; }
  .cta { margin:22px 0 0; text-align:center; }
  .title { margin:18px 0 0; font-weight:600; font-size:15px; }
  .items { margin-top:10px; font-size:13px; }
  .items td { padding:6px 0; font-family:system-ui,sans-serif; border-bottom:1px solid #eef0ea; }
  .items .num { text-align:right; font-variant-numeric:tabular-nums; white-space:nowrap; }
  .items .qty { color:#6b7468; }
  .items .total td { font-weight:700; border-bottom:0; }
  .note { margin:12px 0 0; color:#3d463b; font-size:13px; line-height:1.6; overflow-wrap:anywhere; }
  .cta a { display:inline-block; padding:13px 30px; border-radius:10px; background:#141713; color:#fff; font-size:14px; font-weight:700; text-decoration:none; }
  @media print { body { padding:0; background:#fff; } .sheet { border:0; } .cta { display:none; } }
</style>
</head>
<body>
  <div class="sheet">
    <div class="brand">${escapeHtml(data.label)}</div>
    <div class="head">
      <p class="label">${escapeHtml(t("Payment request"))}</p>
      <h1>${escapeHtml(data.requested)}</h1>
      <p class="ref">${escapeHtml(t("Order"))} ${escapeHtml(data.orderNumber)}</p>
    </div>
    ${summaryHtml(data, t)}
    ${amountBlock}
    <div class="qr">${matrix ? qrToSvg(matrix, { size: 210 }) : ""}</div>
    <p class="qr-hint">${escapeHtml(linkOnly
      ? t("Scan to open the checkout and choose how you would like to pay.")
      : t("Scan with your wallet app. The address and amount fill in automatically."))}</p>
    <table>${details}
      ${expiry}
    </table>
    <div class="warn">${escapeHtml(guardrailText(data, t))}</div>
    ${url ? `<p class="cta"><a href="${escapeHtml(url)}">${escapeHtml(linkOnly ? t("Pay now") : t("Pay in a browser"))}</a></p>` : ""}
    <div class="foot">${escapeHtml(t(NEVER_ASKED))}</div>
  </div>
</body>
</html>`;
}

export function emailSnippet(data: ReceiptData, { t = identity }: ReceiptOptions = {}): string {
  const url = safePaymentUrl(data.paymentUrl);
  const button = url
    ? `<tr><td style="padding:22px 0 6px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:13px 26px;border-radius:9px;background:#141713;color:#ffffff;font:700 14px Arial,sans-serif;text-decoration:none">${escapeHtml(say(t, "Pay {amount}", { amount: data.requested }))}</a></td></tr>`
    : "";
  const payment = isLinkOnly(data)
    ? `<div style="margin-top:10px;font-size:13px">${data.coins.map(escapeHtml).join(" · ")}</div>`
    : `<div style="margin-top:10px;font-size:13px;font-family:'Courier New',monospace">${escapeHtml(data.amount)} ${escapeHtml(data.coin)}</div>
    <div style="margin-top:4px;font-size:12px;color:#5c6659">${escapeHtml(say(t, "on {network}", { network: data.networkLabel ?? "" }))}</div>
    <div style="margin-top:12px;font-size:11px;color:#5c6659">${escapeHtml(t("Send to"))}</div>
    <div style="font-size:11px;font-family:'Courier New',monospace;word-break:break-all">${escapeHtml(data.address)}</div>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:520px;font-family:Arial,Helvetica,sans-serif;color:#172018">
  <tr><td style="padding:0 0 6px;font-size:14px;font-weight:bold">${escapeHtml(data.label)}</td></tr>
  <tr><td style="padding:0 0 14px;font-size:12px;color:#5c6659">${escapeHtml(t("Order"))} ${escapeHtml(data.orderNumber)}</td></tr>
  <tr><td style="padding:16px;border:1px solid #e2e6dd;border-radius:10px;background:#fffffb">
    <div style="font-size:26px;font-weight:bold">${escapeHtml(data.requested)}</div>
    ${data.summary?.title ? `<div style="margin-top:6px;font-size:13px">${escapeHtml(data.summary.title)}</div>` : ""}
    ${payment}
  </td></tr>
  ${button}
  <tr><td style="padding:16px 0 0"><div style="padding:12px 14px;border-left:3px solid #bd623f;background:#fdf2ec;font-size:12px;line-height:1.6;color:#7a3f27">${escapeHtml(guardrailText(data, t))}</div></td></tr>
  <tr><td style="padding:16px 0 0;font-size:10px;line-height:1.6;color:#6b7468">${escapeHtml(t(NEVER_ASKED))}</td></tr>
</table>`;
}

export function mailtoUrl(data: ReceiptData, { to = "", t = identity, formatDate = defaultDate }: ReceiptOptions & { to?: string } = {}): string {
  const lines = [t("Hello,"), "", say(t, "Here is your payment request from {name}.", { name: data.label }), "", `${t("Order")}: ${data.orderNumber}`, `${t("Amount")}: ${data.requested}`];
  const summary = summaryTextLines(data, t);
  if (summary.length) lines.push("", ...summary);
  if (!isLinkOnly(data)) {
    lines.push(`${t("Pay with")}: ${data.amount ?? ""} ${data.coin ?? ""}`, `${t("Network")}: ${data.networkLabel ?? ""}`, "", t("Send to this address:"), data.address ?? "");
  }
  if (data.expiresAt) lines.push("", say(t, "Please pay before {date}.", { date: formatDate(data.expiresAt) }));
  const url = safePaymentUrl(data.paymentUrl);
  if (url) lines.push("", t("Open the checkout:"), url);
  lines.push("", guardrailText(data, t), "", t(NEVER_ASKED));
  const query = new URLSearchParams({ subject: say(t, "Payment request {order} - {name}", { order: data.orderNumber, name: data.label }), body: lines.join("\n") });
  return `mailto:${encodeURIComponent(to)}?${query.toString().replace(/\+/g, "%20")}`;
}

function pdfString(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
}

export function toWinAnsi(text: string): string {
  return text
    .replace(/[‘’‛]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/ /g, " ")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, "");
}

function textOp(x: number, y: number, size: number, text: string, { font = "F1", color = "0 0 0" } = {}): string {
  return `BT /${font} ${size} Tf ${color} rg ${x} ${y} Td (${pdfString(toWinAnsi(text))}) Tj ET\n`;
}

export function wrapText(text: string, maxChars: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (word.length > maxChars) {
      if (line) {
        lines.push(line);
        line = "";
      }
      for (let at = 0; at < word.length; at += maxChars) lines.push(word.slice(at, at + maxChars));
      continue;
    }
    const joined = `${line} ${word}`.trim();
    if (joined.length > maxChars) {
      lines.push(line);
      line = word;
    } else {
      line = joined;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function qrOps(matrix: QrMatrix, originX: number, originY: number, span: number): string {
  const module = span / matrix.size;
  let ops = `1 1 1 rg ${originX - module * 2} ${originY - module * 2} ${span + module * 4} ${span + module * 4} re f\n0 0 0 rg\n`;
  for (let row = 0; row < matrix.size; row += 1) {
    for (let column = 0; column < matrix.size; column += 1) {
      if (!matrix.data[row * matrix.size + column]) continue;
      const x = originX + column * module;
      const y = originY + span - (row + 1) * module;
      ops += `${x.toFixed(2)} ${y.toFixed(2)} ${(module + 0.02).toFixed(2)} ${(module + 0.02).toFixed(2)} re f\n`;
    }
  }
  return ops;
}

function latin1Bytes(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) bytes[index] = text.charCodeAt(index) & 0xff;
  return bytes;
}

function buildPdf(contentStream: string, links: { rect: number[]; uri: string }[], height: number): string {
  const annotationIds = links.map((_, index) => 7 + index);
  const annotations = links.map(({ rect, uri }) =>
    `<< /Type /Annot /Subtype /Link /Rect [${rect.join(" ")}] /Border [0 0 0] /A << /Type /Action /S /URI /URI (${pdfString(uri)}) >> >>`);
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PDF_WIDTH} ${height}] /Resources << /Font << /F1 5 0 R /F2 6 0 R >> >> /Contents 4 0 R`
      + `${annotationIds.length ? ` /Annots [${annotationIds.map((id) => `${id} 0 R`).join(" ")}]` : ""} >>`,
    `<< /Length ${contentStream.length} >>\nstream\n${contentStream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
    ...annotations,
  ];
  let pdf = "%PDF-1.4\n";
  const offsets: number[] = [];
  objects.forEach((body, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) pdf += `${String(offset).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;
  return pdf;
}

export function receiptPdf(data: ReceiptData, matrix: QrMatrix, { t = identity, formatDate = defaultDate }: ReceiptOptions = {}): Uint8Array<ArrayBuffer> {
  const linkOnly = isLinkOnly(data);
  const url = safePaymentUrl(data.paymentUrl);
  const rows: [string, string][] = linkOnly
    ? (data.expiresAt ? [[t("Pay before"), formatDate(data.expiresAt)]] : [])
    : [
      [t("Network"), data.networkLabel ?? ""],
      [t("Send to"), data.address ?? ""],
      ...(data.tokenAddress ? [[t("Token"), data.tokenAddress] as [string, string]] : []),
      ...(data.expiresAt ? [[t("Pay before"), formatDate(data.expiresAt)] as [string, string]] : []),
    ];
  const nameLines = wrapText(data.label, 44);
  const summaryLines = summaryTextLines(data, t).flatMap((line) => (line ? wrapText(line, 70) : [""]));
  const guardLines = wrapText(guardrailText(data, t), 62);
  const urlLines = url ? wrapText(url, 60) : [];
  const footLines = wrapText(t(NEVER_ASKED), 74);
  const qrSpan = 150;
  const rowLines = rows.reduce((count, [, value]) => count + wrapText(value, 46).length, 0);
  const needed = 56 + (nameLines.length - 1) * 16 + 34 + 30 + 20 + 26 + 30 + 22 + qrSpan + 22 + 30 + rowLines * 12 + rows.length * 5 + 8
    + (summaryLines.length ? 14 + summaryLines.length * 12 : 0) + guardLines.length * 12 + (url ? 28 + urlLines.length * 10 : 0) + 18 + footLines.length * 10 + 30;
  const height = Math.max(PDF_HEIGHT, Math.ceil(needed));

  let y = height - 56;
  let ops = "";
  for (const [index, line] of nameLines.entries()) {
    if (index) y -= 16;
    ops += textOp(40, y, 13, line);
  }
  y -= 34;
  ops += textOp(40, y, 9, t("Payment request"), { color: "0.42 0.45 0.41" });
  y -= 30;
  ops += textOp(40, y, 28, data.requested);
  y -= 20;
  ops += textOp(40, y, 9, `${t("Order")} ${data.orderNumber}`, { font: "F2", color: "0.42 0.45 0.41" });
  if (summaryLines.length) {
    y -= 14;
    for (const line of summaryLines) {
      y -= 12;
      ops += textOp(40, y, 9, line);
    }
  }
  y -= 26;
  ops += `0.89 0.90 0.87 rg 40 ${y} ${PDF_WIDTH - 80} 1 re f\n`;
  y -= 30;
  ops += textOp(40, y, 9, linkOnly ? t("Pay with") : t("Send exactly this amount"), { color: "0.42 0.45 0.41" });
  y -= 22;
  ops += textOp(40, y, 16, linkOnly ? data.coins.join("  ") : `${data.amount ?? ""} ${data.coin ?? ""}`, { font: "F2" });
  y -= qrSpan + 22;
  ops += qrOps(matrix, (PDF_WIDTH - qrSpan) / 2, y, qrSpan);
  y -= 30;
  for (const [heading, value] of rows) {
    ops += textOp(40, y, 8, heading, { color: "0.42 0.45 0.41" });
    for (const line of wrapText(value, 46)) {
      ops += textOp(105, y, 8.5, line, { font: "F2" });
      y -= 12;
    }
    y -= 5;
  }
  y -= 8;
  const guardHeight = 12 * guardLines.length;
  ops += `0.74 0.38 0.25 rg 40 ${y - guardHeight + 8} 2 ${guardHeight} re f\n`;
  for (const line of guardLines) {
    ops += textOp(52, y, 8.5, line, { color: "0.48 0.25 0.15" });
    y -= 12;
  }
  const links: { rect: number[]; uri: string }[] = [];
  if (url) {
    y -= 16;
    ops += textOp(40, y, 8, linkOnly ? t("Payment link") : t("Or pay in a browser"), { color: "0.42 0.45 0.41" });
    y -= 12;
    const linkTop = y + 9;
    for (const line of urlLines) {
      ops += textOp(40, y, 7.5, line, { font: "F2", color: "0.25 0.34 0.05" });
      y -= 10;
    }
    links.push({ rect: [38, y + 7, PDF_WIDTH - 38, linkTop], uri: url });
  }
  y -= 18;
  for (const line of footLines) {
    ops += textOp(40, y, 7.5, line, { color: "0.42 0.45 0.41" });
    y -= 10;
  }
  return latin1Bytes(buildPdf(ops, links, height));
}
