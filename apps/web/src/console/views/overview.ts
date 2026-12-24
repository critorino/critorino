import { isOpen } from "@critorino/core/invoices";

import { byId } from "../../lib/dom.ts";
import { coinLabel, networkLabel } from "../../lib/icons.ts";
import { el, renderTable, type Cell } from "../../lib/table.ts";
import { ctx, formatAmount, formatUsd, hidden, invoiceStatuses, relativeTime, usdValue } from "../context.ts";
import { dueLists } from "./payouts.ts";
import { holdings } from "../scan.ts";

export function renderFailures(holder: HTMLElement, failures: readonly string[], notes: readonly string[] = []): void {
  const notice = (title: string, lines: readonly string[]): HTMLElement[] => {
    if (!lines.length) return [];
    const box = el("div", "notice notice-warn");
    const list = el("ul", "failure-list");
    for (const line of lines) list.append(el("li", "", line));
    box.append(el("strong", "", title), list);
    return [box];
  };
  holder.replaceChildren(
    ...notice(failures.length === 1 ? "One part could not be read" : `${failures.length} parts could not be read`, failures),
    ...notice("Worth knowing", notes),
  );
}

export function renderOverview(): void {
  const { vault, networks, refreshing } = ctx();
  const scan = vault.data.scan;
  const statuses = invoiceStatuses();
  const due = dueLists();
  byId("overview-due").hidden = !due.length;
  byId("overview-due-text").textContent = due.length === 1 ? `${due[0]!.name} is due since ${due[0]!.next}.` : `${due.length} payout lists are due.`;
  byId("open-count").textContent = String([...statuses.values()].filter(isOpen).length);

  if (!scan) {
    byId("total-value").textContent = refreshing ? "Reading..." : "Not read yet";
    byId("total-note").textContent = "Refresh to read balances from the blockchains.";
    renderTable(byId<HTMLTableElement>("holdings"), ["Asset", "Network", "Amount", "Value"], [], "No balances read yet.");
    renderFailures(byId("scan-failures"), []);
    return;
  }

  const rows = holdings(scan, networks);
  let total = 0;
  let unpriced = 0;
  const cells: Cell[][] = rows
    .map((holding) => ({ holding, value: holding.atomic > 0n ? usdValue(holding.atomic, holding.decimals, holding.asset) : 0 }))
    .sort((left, right) => (right.value ?? 0) - (left.value ?? 0))
    .map(({ holding, value }) => {
      if (value === null) unpriced += 1;
      else total += value;
      const amount = holding.unknown
        ? `${formatAmount(holding.atomic, holding.decimals)} + ${holding.unknown} unread`
        : formatAmount(holding.atomic, holding.decimals);
      return [
        coinLabel(holding.asset),
        networkLabel(holding.network.id, holding.network.label),
        { text: hidden(amount), className: "figure" },
        { text: formatUsd(value), className: "figure" },
      ];
    });
  const partial = unpriced > 0 || rows.some((holding) => holding.unknown > 0) || scan.failures.length > 0;
  byId("total-value").textContent = formatUsd(total);
  byId("total-note").textContent = `${partial ? "Partial: some balances or prices could not be read. " : ""}Read ${relativeTime(scan.at)}.`;
  renderTable(byId<HTMLTableElement>("holdings"), ["Asset", "Network", "Amount", "Value"], cells, "Every watched address is empty.");
  renderFailures(byId("scan-failures"), scan.failures);
}
