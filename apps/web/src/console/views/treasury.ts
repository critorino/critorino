import { explorerLink } from "@critorino/core/networks";
import { decimalsFor } from "@critorino/core/networks";

import { byId, copyText, download, toast } from "../../lib/dom.ts";
import { coinIcon } from "../../lib/icons.ts";
import { el, link, renderTable, type Cell } from "../../lib/table.ts";
import { ctx, formatAmount, hidden } from "../context.ts";
import { isFunded } from "../scan.ts";

const PAGE_SIZE = 25;
let page = 0;

function copyButton(value: string): HTMLButtonElement {
  const button = el("button", "button button-quiet", "Copy");
  button.type = "button";
  button.setAttribute("aria-label", `Copy ${value}`);
  button.addEventListener("click", async () => toast((await copyText(value)) ? "Copied." : "Copying failed."));
  return button;
}

function csvField(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

function exportBalances(): void {
  const scan = ctx().vault.data.scan;
  if (!scan) {
    toast("Refresh first; there are no balances to export.");
    return;
  }
  const lines = ["network,address_number,address,asset,amount_base_units"];
  for (const row of scan.rows) {
    for (const [asset, value] of Object.entries(row.assets)) {
      if (value !== "0") lines.push([row.network, String(row.index), row.address, asset, value ?? "unknown"].map(csvField).join(","));
    }
  }
  download(`${lines.join("\n")}\n`, `critorino-balances-${new Date(scan.at).toISOString().slice(0, 10)}.csv`, "text/csv");
}

export function bindTreasury(): void {
  byId("export-balances").addEventListener("click", exportBalances);
  const select = byId<HTMLSelectElement>("treasury-network");
  for (const id of ["treasury-network", "treasury-search", "treasury-funded"]) {
    byId(id).addEventListener("input", () => {
      page = 0;
      renderTreasury();
    });
  }
  select.addEventListener("change", () => renderTreasury());
}

export function renderTreasury(): void {
  const { vault } = ctx();
  const networks = ctx().networks.filter((network) => !network.receiveOnly);
  const select = byId<HTMLSelectElement>("treasury-network");
  if (select.options.length !== networks.length) {
    const chosen = select.value;
    select.replaceChildren(...networks.map((network) => new Option(network.label, network.id)));
    if (chosen) select.value = chosen;
  }
  const network = networks.find((entry) => entry.id === select.value) ?? networks[0];
  if (!network) return;
  const fundedOnly = byId<HTMLInputElement>("treasury-funded").checked;
  const query = byId<HTMLInputElement>("treasury-search").value.trim().toLowerCase();
  const rows = (vault.data.scan?.rows ?? [])
    .filter((row) => row.network === network.id)
    .filter((row) => !fundedOnly || isFunded(row) || Object.values(row.assets).includes(null))
    .filter((row) => !query || row.address.toLowerCase().includes(query) || String(row.index) === query)
    .sort((left, right) => left.index - right.index);

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  page = Math.min(page, pages - 1);
  const cells: Cell[][] = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((row) => {
    const balances = el("span", "balances");
    for (const [asset, value] of Object.entries(row.assets)) {
      if (value === "0") continue;
      const tag = el("span", value === null ? "tag tag-warn" : "tag", value === null ? `${asset} unknown` : hidden(`${formatAmount(value, decimalsFor(network, asset))} ${asset}`));
      if (asset === "BTC" || asset === "ETH" || asset === "BNB" || asset === "SOL" || asset === "USDC" || asset === "USDT") tag.prepend(coinIcon(asset));
      balances.append(tag);
    }
    if (!balances.childNodes.length) balances.append(el("span", "hint", "Empty"));
    const address = el("span", "address-cell");
    address.append(link(row.address, explorerLink(network, "address", row.address)), copyButton(row.address));
    return [{ text: String(row.index), className: "figure" }, address, balances];
  });
  const scanned = vault.data.scan?.depth[network.id];
  const empty = !vault.data.scan
    ? "Refresh to read balances."
    : fundedOnly ? `No funded addresses among the first ${scanned ?? 0} on ${network.label}.` : "No addresses match.";
  renderTable(byId<HTMLTableElement>("treasury-table"), ["No.", "Address", "Balance"], cells, empty);

  const pager = byId("treasury-pager");
  pager.replaceChildren();
  if (pages > 1) {
    const previous = el("button", "button", "Previous");
    const next = el("button", "button", "Next");
    previous.type = next.type = "button";
    previous.disabled = page === 0;
    next.disabled = page >= pages - 1;
    previous.addEventListener("click", () => { page -= 1; renderTreasury(); });
    next.addEventListener("click", () => { page += 1; renderTreasury(); });
    pager.append(previous, el("span", "hint", `Page ${page + 1} of ${pages}, ${rows.length} addresses`), next);
  }
}
