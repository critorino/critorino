import type { CoinId, NetworkId, PaymentPayload } from "@critorino/core/paylink";
import { formatMoney, orderSummary, type Currency } from "@critorino/core/summary";

import { byId } from "./dom.ts";
import { coinIcon, networkIcon } from "./icons.ts";
import type { OrderDetails } from "./order-details.ts";
import { f, moneyLocale, t } from "./page-language.ts";

export interface PreviewOrder {
  name: string;
  amount: string;
  currency: Currency;
  details: OrderDetails | undefined;
  offered: readonly { coin: CoinId; rails: readonly NetworkId[] }[];
  labelOf: (network: NetworkId) => string;
  /** Said while no coin is accepted. */
  noCoins: string;
  payload: () => PaymentPayload;
}

function setText(id: string, text: string | null): void {
  const node = byId(id);
  node.hidden = !text;
  node.textContent = text ?? "";
}

function summaryRow(name: string, value: string): HTMLTableRowElement {
  const row = document.createElement("tr");
  const head = document.createElement("th");
  head.scope = "row";
  head.textContent = name;
  const cell = document.createElement("td");
  cell.className = "num figure";
  cell.textContent = value;
  row.append(head, cell);
  return row;
}

function coinChip(coin: CoinId, rails: readonly NetworkId[], labelOf: (network: NetworkId) => string): HTMLElement {
  const chip = document.createElement("span");
  chip.className = "chip coin-chip";
  const name = document.createElement("b");
  name.textContent = coin;
  chip.title = f("{coin} on {networks}", { coin, networks: rails.map(labelOf).join(", ") });
  chip.setAttribute("aria-label", chip.title);
  const marks = document.createElement("span");
  marks.className = "rail-marks";
  marks.setAttribute("aria-hidden", "true");
  marks.append(...rails.map((rail) => networkIcon(rail)));
  chip.append(coinIcon(coin), name, marks);
  return chip;
}

/** Draws what the customer will see. Returns the total as it is shown. */
export function renderPreview(order: PreviewOrder): string {
  const { amount, currency, details } = order;
  setText("pv-title", details?.title ?? null);
  setText("pv-note", details?.note ?? null);
  byId("pv-name").textContent = order.name || t("Your name");
  let total = currency === "USD" ? formatMoney("0", currency, moneyLocale) : `0 ${currency}`;
  try {
    if (amount && Number(amount) > 0) total = formatMoney(amount, currency, moneyLocale);
  } catch {
    total = amount;
  }
  byId("pv-amount").textContent = total;
  byId("side-preview").querySelector(".preview-card")?.classList.toggle("is-filled", Boolean(amount && order.name));

  let summary = null;
  try {
    summary = details?.items.length || details?.shipping || details?.tax || details?.discount ? orderSummary(order.payload(), moneyLocale) : null;
  } catch {
    summary = null;
  }
  byId("pv-summary").hidden = !summary?.lines.length;
  if (summary?.lines.length) {
    byId("pv-lines").replaceChildren(
      ...summary.lines.map((line) => summaryRow(line.quantity > 1 ? `${line.name} × ${line.quantity}` : line.name, line.total)),
      ...summary.adjustments.map((entry) => summaryRow(t(entry.label), entry.amount)),
    );
    byId("pv-total").textContent = summary.total;
  }
  byId("pv-coins").replaceChildren(...(order.offered.length
    ? order.offered.map(({ coin, rails }) => coinChip(coin, rails, order.labelOf))
    : [Object.assign(document.createElement("span"), { className: "hint", textContent: order.noCoins })]));
  return total;
}

/** The finished link takes the place of the preview, and the other way round. */
export function showResult(visible: boolean): void {
  byId("link-result").hidden = !visible;
  byId("side-preview").hidden = visible;
}
