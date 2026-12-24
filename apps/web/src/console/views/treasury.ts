import { decimalsFor, explorerLink, type Network } from "@critorino/core/networks";

import { copyButton } from "../../lib/copy.ts";
import { byId, download, toast } from "../../lib/dom.ts";
import { coinIcon } from "../../lib/icons.ts";
import { el, link, renderTable, type Cell } from "../../lib/table.ts";
import { ctx, formatAmount, hidden, save } from "../context.ts";
import { addressesFor, isFunded, isUnread, PAGE_SIZE, readBalances, watches } from "../scan.ts";
import type { AddressBalance } from "../storage.ts";

/** Between these many the page can breathe, so a long search or export never freezes it. */
const STEP = 200;
const LAST_NUMBER = 2 ** 31 - 1;

interface Listed {
  index: number;
  address: string;
}

let page = 0;
let turn = 0;
let reading = false;
/** The addresses already worked out, by key and network. They come from the public key alone, so they need no connection. */
const known = new Map<string, Listed[]>();

const count = (): number => Number(byId<HTMLSelectElement>("treasury-count").value);

function listed(network: Network, start: number, amount: number): Listed[] {
  const { keys } = ctx().vault.data;
  if (!keys) return [];
  const name = `${network.id} ${network.kind === "SOLANA" ? keys.solAddresses?.join() : network.kind === "BITCOIN" ? keys.btcXpub : network.kind === "TRON" ? keys.tronXpub : network.kind === "MONERO" ? JSON.stringify(keys.monero) : keys.evmXpub}`;
  const have = known.get(name) ?? [];
  known.set(name, have);
  const missing = Array.from({ length: amount }, (_, offset) => start + offset).filter((index) => !have[index]);
  if (missing.length) for (const entry of addressesFor(keys, network, missing[0]!, missing.at(-1)! - missing[0]! + 1)) have[entry.index] = entry;
  return have.slice(start, start + amount).filter(Boolean);
}

/** Every address of the list, a few at a time. Null when somebody asked for something else meanwhile. */
async function everyone(network: Network, total: number, onStep: (done: number) => void): Promise<Listed[] | null> {
  const mine = turn;
  const all: Listed[] = [];
  for (let start = 0; start < total; start += STEP) {
    const part = listed(network, start, Math.min(STEP, total - start));
    all.push(...part);
    if (part.length < Math.min(STEP, total - start)) break;
    onStep(all.length);
    await new Promise((resolve) => setTimeout(resolve));
    if (mine !== turn) return null;
  }
  return all;
}

const balancesOf = (network: Network): Map<number, AddressBalance> => new Map((ctx().arrived.get(network.id) ?? ctx().vault.data.scan?.rows.filter((row) => row.network === network.id) ?? []).map((row) => [row.index, row]));

function balanceCell(network: Network, row: AddressBalance | undefined): Cell {
  if (network.receiveOnly) return { text: "See Activity", className: "hint" };
  if (!row) return { text: ctx().refreshing || reading ? "Reading..." : "Not read yet", className: "hint" };
  const balances = el("span", "balances");
  for (const [asset, value] of Object.entries(row.assets)) {
    if (value === "0") continue;
    const tag = el("span", value === null ? "tag tag-warn" : "tag", value === null ? `${asset} unknown` : hidden(`${formatAmount(value, decimalsFor(network, asset))} ${asset}`));
    if (asset === "BTC" || asset === "ETH" || asset === "BNB" || asset === "SOL" || asset === "USDC" || asset === "USDT") tag.prepend(coinIcon(asset));
    balances.append(tag);
  }
  return balances.childNodes.length ? balances : { text: "Empty", className: "hint" };
}

function csvField(value: string): string {
  return /[",\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value;
}

async function exportList(network: Network): Promise<void> {
  turn += 1;
  const all = await everyone(network, count(), (done) => toast(`Writing ${done.toLocaleString("en-US")} addresses`));
  if (!all) return;
  const read = balancesOf(network);
  const lines = ["network,address_number,address,asset,amount_base_units"];
  for (const { index, address } of all) {
    const held = Object.entries(read.get(index)?.assets ?? {}).filter(([, value]) => value !== "0");
    const amounts = held.length ? held.map(([asset, value]) => [asset, value ?? "unknown"]) : [["", read.has(index) ? "0" : "not read"]];
    for (const amount of amounts) lines.push([network.id, String(index), address, ...amount].map(csvField).join(","));
  }
  download(`${lines.join("\n")}\n`, `critorino-${network.id.toLowerCase()}-addresses.csv`, "text/csv");
  toast(`${all.length.toLocaleString("en-US")} addresses saved.`);
}

/** Reads the addresses on the screen that a refresh does not reach, and remembers them with the rest. */
async function readShown(network: Network, entries: readonly Listed[]): Promise<void> {
  const context = ctx();
  if (reading) return;
  reading = true;
  renderTreasury();
  const rows = await readBalances(network, [...entries]).catch(() => []);
  reading = false;
  const { scan, seen } = context.vault.data;
  if (rows.length && scan) {
    const fresh = new Set(rows.map((row) => row.index));
    scan.rows = [...scan.rows.filter((row) => row.network !== network.id || !fresh.has(row.index)), ...rows];
    const used = (seen[network.id] ??= []);
    for (const row of rows) if (isFunded(row) && !used.some(({ address }) => address === row.address)) used.push({ index: row.index, address: row.address });
    if (context === ctx()) save();
  }
  if (!rows.length || rows.some(isUnread)) toast(`Some balances on ${network.label} could not be read. Try again in a minute.`);
  renderTreasury();
}

export function bindTreasury(): void {
  for (const id of ["treasury-network", "treasury-search", "treasury-funded", "treasury-count"]) {
    byId(id).addEventListener("input", () => {
      page = 0;
      renderTreasury();
    });
  }
  byId("export-balances").addEventListener("click", () => {
    const network = chosen();
    if (network) void exportList(network);
  });
}

function chosen(): Network | undefined {
  const { networks, vault } = ctx();
  const { keys } = vault.data;
  const own = keys ? networks.filter((network) => watches(keys, network)) : [];
  const select = byId<HTMLSelectElement>("treasury-network");
  if (Array.from(select.options, (option) => option.value).join() !== own.map(({ id }) => id).join()) {
    const before = select.value;
    select.replaceChildren(...own.map((network) => new Option(network.label, network.id)));
    if (own.some(({ id }) => id === before)) select.value = before;
  }
  return own.find((entry) => entry.id === select.value) ?? own[0];
}

export function renderTreasury(): void {
  const network = chosen();
  turn += 1;
  if (!network) return;
  const read = balancesOf(network);
  const query = byId<HTMLInputElement>("treasury-search").value.trim();
  const fundedOnly = byId<HTMLInputElement>("treasury-funded").checked;
  byId("treasury-more").hidden = network.kind !== "SOLANA";

  if (fundedOnly) {
    const rows = [...read.values()].filter((row) => (isFunded(row) || isUnread(row)) && (!query || row.address.toLowerCase().includes(query.toLowerCase()) || String(row.index) === query)).sort((left, right) => left.index - right.index);
    return show(network, rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE), rows.length, read, ctx().vault.data.scan ? `No funded addresses read yet on ${network.label}.` : "Refresh to read balances.");
  }
  if (/^\d+$/.test(query)) {
    const index = Number(query);
    return show(network, index <= LAST_NUMBER ? listed(network, index, 1) : [], 1, read, "There is no address with that number.");
  }
  const total = network.kind === "SOLANA" ? Math.min(count(), ctx().vault.data.keys?.solAddresses?.length ?? 0) : count();
  if (!query) return show(network, listed(network, page * PAGE_SIZE, Math.min(PAGE_SIZE, total - page * PAGE_SIZE)), total, read, "No addresses here.");
  const looking = (done: number): void => show(network, [], 0, read, `Looking through ${done.toLocaleString("en-US")} addresses`);
  looking(0);
  void everyone(network, total, looking).then((all) => {
    if (!all) return;
    const rows = all.filter(({ address }) => address.toLowerCase().includes(query.toLowerCase()));
    show(network, rows.slice(0, PAGE_SIZE), Math.min(rows.length, PAGE_SIZE), read, `Not among your first ${total.toLocaleString("en-US")} addresses on ${network.label}. List more to look further.`);
  });
}

function show(network: Network, entries: readonly Listed[], total: number, read: ReadonlyMap<number, AddressBalance>, empty: string): void {
  renderTable(byId<HTMLTableElement>("treasury-table"), ["No.", "Address", "Balance"], entries.map(({ index, address }) => {
    const cell = el("span", "address-cell");
    cell.append(link(address, explorerLink(network, "address", address)), copyButton(address, `Copy address ${index}`));
    return [{ text: String(index), className: "figure" }, cell, balanceCell(network, read.get(index))];
  }), empty);

  const pager = byId("treasury-pager");
  pager.replaceChildren();
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const step = (label: string, to: number, off: boolean): HTMLButtonElement => {
    const button = el("button", "button", label);
    button.type = "button";
    button.disabled = off;
    button.addEventListener("click", () => { page = to; renderTreasury(); });
    return button;
  };
  if (pages > 1) pager.append(step("Previous", page - 1, page === 0), el("span", "hint", `Page ${page + 1} of ${pages.toLocaleString("en-US")}`), step("Next", page + 1, page >= pages - 1));
  const unread = entries.filter(({ index }) => !read.has(index));
  if (!unread.length || network.receiveOnly || !ctx().vault.data.scan || ctx().refreshing) return;
  const more = el("button", "button button-quiet", reading ? "Reading..." : "Read these balances");
  more.type = "button";
  more.disabled = reading;
  more.addEventListener("click", () => void readShown(network, unread));
  pager.append(more);
}
