import { formatAtomic } from "@critorino/core/amounts";
import { collapseInternal } from "@critorino/core/history-types";
import { isOpen, refundFor, removeInvoice, removeSettled, STATUS, type Invoice, type InvoiceStatus, type Settlement } from "@critorino/core/invoices";
import { formatMoney, type Currency } from "@critorino/core/summary";

import { byId, copyText, toast } from "../../lib/dom.ts";
import { networkLabel } from "../../lib/icons.ts";
import { el, link, renderTable, shortText, type Cell } from "../../lib/table.ts";
import { changed, ctx, hidden, invoiceSettlements, invoiceStatuses, relativeTime, save } from "../context.ts";
import { openMove } from "../move.ts";
import { confirmAction } from "../dialogs.ts";
import { renderFailures } from "./overview.ts";

const STATUS_TAGS: Record<InvoiceStatus, { text: string; className: string }> = {
  [STATUS.AWAITING]: { text: "Awaiting payment", className: "tag tag-live" },
  [STATUS.DETECTED]: { text: "Payment seen", className: "tag tag-warn" },
  [STATUS.PAID]: { text: "Paid", className: "tag tag-paid" },
  [STATUS.UNDERPAID]: { text: "Underpaid", className: "tag tag-danger" },
  [STATUS.EXPIRED]: { text: "Expired", className: "tag" },
  [STATUS.UNVERIFIED]: { text: "Check by hand", className: "tag tag-warn" },
};

const usd = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const MOVEMENTS_SHOWN = 50;

const REFUND_REASON = {
  overpaid: "the amount paid above the request",
  underpaid: "everything received, since the payment fell short",
  late: "everything received, since it arrived after the link expired",
} as const;

const networkNamed = (id: string): string => ctx().networks.find((network) => network.id === id)?.label ?? id;

/** What came, in the coin it came in, and how it compares with what was asked for. */
function detailsOf(invoice: Invoice, { status, unit, receivedAtomic, expectedAtomic, excessAtomic, estimated, late }: Settlement): string {
  if (status === STATUS.UNVERIFIED && !unit) return "Its address holds money that no payment explains. Look it up in the explorer";
  if (!unit || receivedAtomic === null) return late ? "Arrived after it expired" : "";
  const units = (atomic: bigint): string => formatAtomic(atomic, unit.decimals);
  const offered = !unit.networkId || Object.hasOwn(invoice.addresses, unit.networkId) && (!invoice.network || invoice.network === unit.networkId || unit.networkId === "POLYGON");
  const short = expectedAtomic !== null && status !== STATUS.PAID;
  return [
    `${units(receivedAtomic)}${short ? ` of ${estimated ? "about " : ""}${units(expectedAtomic)}` : ""} ${unit.coin}`,
    ...(offered ? [] : [`on ${networkNamed(unit.networkId)}, which the link did not offer`]),
    ...(excessAtomic === null ? [] : [`${units(excessAtomic)} more than asked`]),
    ...(late ? ["arrived after it expired"] : []),
  ].join(", ");
}

function statusCell(invoice: Invoice, settlement: Settlement): Node {
  const cell = el("span", "status-cell");
  const tag = STATUS_TAGS[settlement.status];
  cell.append(el("span", tag.className, tag.text));
  const details = detailsOf(invoice, settlement);
  if (details) cell.append(el("span", "hint", hidden(details)));
  return cell;
}

function sendBack(invoice: Invoice, settlement: Settlement): void {
  const refund = refundFor(invoice, settlement);
  if (!refund) return;
  if (ctx().networks.find((network) => network.id === refund.networkId)?.receiveOnly) {
    void confirmAction("Send it from your Monero wallet", `Send ${formatAtomic(refund.atomic, refund.decimals)} ${refund.coin} back for ${invoice.order}: ${REFUND_REASON[refund.reason]}. Monero does not show who paid, so ask the customer for their address. Keys, Monero shows the 25 words that open this wallet in a Monero app.`, "Understood");
    return;
  }
  const senders = refund.senders.length ? ` It came from ${refund.senders.join(", ")}.` : "";
  openMove({
    networkId: refund.networkId,
    asset: refund.coin,
    amount: formatAtomic(refund.atomic, refund.decimals),
    note: `Refund for ${invoice.order}: ${REFUND_REASON[refund.reason]}.${senders} Ask the customer for an address they control and send there: a payment from an exchange comes from the exchange's address, and a refund sent back to it can be lost. The network fee comes out of your funds.`,
  });
}

function action(text: string, handler: () => void): HTMLButtonElement {
  const button = el("button", "button button-quiet", text);
  button.type = "button";
  button.addEventListener("click", handler);
  return button;
}

export function bindActivity(): void {
  byId("activity-open").addEventListener("change", renderActivity);
  byId("activity-clear").addEventListener("click", async () => {
    const statuses = invoiceStatuses();
    const data = ctx().vault.data;
    const kept = removeSettled(data.invoices, statuses);
    const removed = data.invoices.length - kept.length;
    if (!removed) {
      toast("No paid or expired requests to clear.");
      return;
    }
    if (!(await confirmAction("Clear settled requests", `${removed} paid or expired request${removed === 1 ? "" : "s"} will be removed from this list. The payments themselves stay on the blockchain.`, "Clear them"))) return;
    data.invoices = kept;
    save();
    changed();
  });
}

export function renderActivity(): void {
  const data = ctx().vault.data;
  const settlements = invoiceSettlements();
  const statuses = new Map([...settlements].map(([order, settlement]) => [order, settlement.status]));
  const openOnly = byId<HTMLInputElement>("activity-open").checked;
  const invoices = data.invoices.filter((invoice) => !openOnly || isOpen(statuses.get(invoice.order) ?? STATUS.AWAITING));
  const rows: Cell[][] = invoices.map((invoice) => {
    const status = statuses.get(invoice.order) ?? STATUS.AWAITING;
    const actions = el("span", "row-actions");
    const settlement = settlements.get(invoice.order);
    if (settlement && refundFor(invoice, settlement)) actions.append(action("Send back", () => sendBack(invoice, settlement)));
    if (invoice.url) actions.append(action("Copy link", async () => toast((await copyText(invoice.url ?? "")) ? "Link copied." : "Copying failed.")));
    actions.append(action("Forget", async () => {
      if (!(await confirmAction("Forget this request", `${invoice.order} will be removed from this list. A customer holding the link can still pay it, and the payment would arrive unnoticed here.`, "Forget it"))) return;
      data.invoices = removeInvoice(data.invoices, invoice.order);
      save();
      changed();
    }));
    return [
      relativeTime(invoice.createdAt),
      { text: invoice.order, className: "figure" },
      invoice.label,
      { text: invoice.amountUsd !== null ? usd.format(invoice.amountUsd) : invoice.amountCoin && invoice.coin ? formatMoney(invoice.amountCoin, invoice.coin as Currency) : "Unknown", className: "figure" },
      settlement ? statusCell(invoice, settlement) : STATUS_TAGS[status],
      { text: String(invoice.index), className: "figure" },
      actions,
    ];
  });
  renderTable(byId<HTMLTableElement>("invoice-table"), ["Created", "Order", "For", "Amount", "Status", "Address", ""], rows,
    openOnly ? "No open requests." : "No payment requests yet. Create one under Payment links.");

  const history = ctx().history;
  const historyRows: Cell[][] = collapseInternal(history?.rows ?? []).slice(0, MOVEMENTS_SHOWN).map((row) => [
    row.timestamp === null ? (row.confirmed ? "Unknown time" : "Pending") : relativeTime(row.timestamp),
    networkLabel(row.networkId, row.networkLabel ?? row.networkId),
    { text: row.direction === "in" ? "Received" : row.direction === "out" ? "Sent" : "Between your addresses", className: row.direction === "in" ? "tag tag-paid" : "tag" },
    { text: hidden(`${formatAtomic(BigInt(row.atomic), row.decimals)} ${row.asset}`), className: "figure" },
    link(shortText(row.txid, 10, 8), row.explorerUrl ?? null),
  ]);
  renderTable(byId<HTMLTableElement>("history-table"), ["When", "Network", "Type", "Amount", "Transaction"], historyRows,
    history ? "No transactions on the watched addresses." : "Transactions are read on each refresh and not stored. Refresh to read them.");
  renderFailures(byId("history-failures"), history?.failures ?? [], ctx().notes);
}
