import { watcher } from "../lib/native.ts";
import { syncWatch } from "../lib/recent.ts";
import type { WatchedRequest } from "../watch/main.ts";
import { fetchHistory, type HistoryResult } from "@critorino/chains/history";
import type { NetworkConfig } from "@critorino/chains/types";
import { formatAtomic } from "@critorino/core/amounts";
import { newestFirst, type AddressesByNetwork, type WatchedAddress } from "@critorino/core/history-types";
import { invoiceIndices, isOpen, rememberPaid, settle, STATUS, worthReading, type InvoiceStatus, type Settlement } from "@critorino/core/invoices";
import { networksFor, type ChainEnv, type Network } from "@critorino/core/networks";

import { toast } from "../lib/dom.ts";
import { EnvironmentMismatch, loadNetworks, loadPrices, type Prices } from "../lib/site.ts";
import { readMonero } from "./monero.ts";
import { isFunded, isUnread, scanBalances, watches } from "./scan.ts";
import { type AddressBalance, saveVault, uiPrefs, type OpenVault, type UiPrefs } from "./storage.ts";

const WATCH_MS = 24 * 3_600_000;
/** Addresses per network whose movements are listed, besides those of open requests: the ones handed out last. */
const LISTED_ADDRESSES = 40;

export interface Context {
  vault: OpenVault;
  env: ChainEnv;
  networks: Network[];
  served: boolean;
  publicUrl: string | null;
  tunnel: boolean;
  canTunnel: boolean;
  cardApi: string | null;
  swapApi: string | null;
  rampApi: string | null;
  warning: string | null;
  prices: Prices | null;
  history: HistoryResult | null;
  notes: string[];
  refreshing: boolean;
  /** What a refresh has read so far, only to be shown. Nothing is decided with it until every network is in. */
  arrived: Map<string, AddressBalance[]>;
  ui: UiPrefs;
}

type Listener = () => void;
const listeners = new Set<Listener>();
let current: Context | null = null;
let saveTimer: number | undefined;
let sending = 0;

/** While money leaves, the console stays open: after each transfer it writes down what was sent, so nobody is paid twice. */
export async function whileSending<T>(work: () => Promise<T>): Promise<T> {
  sending += 1;
  try {
    return await work();
  } finally {
    sending -= 1;
  }
}

export const isSending = (): boolean => sending > 0;

export function ctx(): Context {
  if (!current) throw new Error("The console is locked.");
  return current;
}

export function isOpenConsole(): boolean {
  return current !== null;
}

export function onChange(listener: Listener): void {
  listeners.add(listener);
}

export function changed(): void {
  for (const listener of listeners) listener();
}

export async function startContext(vault: OpenVault): Promise<Context> {
  const env: ChainEnv = vault.data.keys?.mainnet === false ? "testnet" : "mainnet";
  let networks: Network[];
  let served = false;
  let publicUrl: string | null = null;
  let tunnel = false;
  let canTunnel = false;
  let cardApi: string | null = null;
  let swapApi: string | null = null;
  let rampApi: string | null = null;
  let warning: string | null = null;
  try {
    const site = await loadNetworks(env);
    networks = site.networks;
    served = site.served;
    publicUrl = site.publicUrl;
    tunnel = site.tunnel;
    canTunnel = site.canTunnel;
    cardApi = site.cardApi;
    swapApi = site.swapApi;
    rampApi = site.rampApi;
  } catch (error) {
    networks = networksFor(env);
    warning = error instanceof EnvironmentMismatch
      ? `The server in front of this page serves the other network. Your keys are for ${env}, so this console reads ${env} directly and the server's links and prices are not used.`
      : null;
  }
  current = { vault, env, networks, served, publicUrl, tunnel, canTunnel, cardApi, swapApi, rampApi, warning, prices: null, history: null, notes: [], refreshing: false, arrived: new Map(), ui: uiPrefs() };
  return current;
}

export function stopContext(): void {
  window.clearTimeout(saveTimer);
  current = null;
}

export function save(): void {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    if (!current) return;
    saveVault(current.vault).catch(() => toast("This device refused to save the vault. Changes last until you close Critorino."));
  }, 300);
}

export async function saveNow(): Promise<void> {
  window.clearTimeout(saveTimer);
  if (current) await saveVault(current.vault);
}

export function networkById(id: string): Network | undefined {
  return ctx().networks.find((network) => network.id === id);
}

export function formatAmount(atomic: bigint | string | null, decimals: number): string {
  if (atomic === null) return "Unknown";
  return formatAtomic(BigInt(atomic), decimals);
}

/** Prices come with a refresh. Something that needs one before that asks here. */
export async function ensurePrices(): Promise<void> {
  const context = ctx();
  context.prices ??= await loadPrices().catch(() => null);
}

export function usdValue(atomic: bigint, decimals: number, asset: string): number | null {
  const rate = ctx().prices?.rates[asset];
  return rate === undefined ? null : Number(formatAtomic(atomic, decimals)) * rate;
}

export function formatUsd(value: number | null): string {
  if (value === null) return "No price";
  if (ctx().ui.hideBalances) return "Hidden";
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(value);
}

export function hidden(text: string): string {
  return ctx().ui.hideBalances ? "Hidden" : text;
}

export function relativeTime(epochMs: number | null): string {
  if (epochMs === null) return "Unknown time";
  const seconds = Math.round((Date.now() - epochMs) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours} h ago`;
  return new Date(epochMs).toLocaleDateString();
}

export function fundedIndices(): Set<number> | null {
  const { scan, seen } = ctx().vault.data;
  if (!scan) return null;
  const indices = new Set<number>();
  for (const row of scan.rows) if (isFunded(row)) indices.add(row.index);
  for (const list of Object.values(seen)) for (const entry of list) indices.add(entry.index);
  return indices;
}

function addressBalances(): Record<string, Record<string, { funded: boolean }>> {
  const result: Record<string, Record<string, { funded: boolean }>> = {};
  for (const row of ctx().vault.data.scan?.rows ?? []) {
    (result[row.network] ??= {})[row.address] = { funded: isFunded(row) };
  }
  return result;
}

function unreadableRails(): string[] {
  const rails = new Set<string>();
  for (const row of ctx().vault.data.scan?.rows ?? []) if (isUnread(row)) rails.add(row.network);
  for (const failure of ctx().history?.failures ?? []) {
    const network = ctx().networks.find((entry) => failure.startsWith(entry.label) || failure.startsWith(entry.id));
    if (network) rails.add(network.id);
  }
  return [...rails];
}

export function invoiceSettlements(): Map<string, Settlement> {
  const sources = { addressBalances: addressBalances(), historyRows: ctx().history?.rows ?? [], unreadableRails: unreadableRails(), rates: ctx().prices?.rates ?? {} };
  return new Map(ctx().vault.data.invoices.map((invoice) => [invoice.order, settle(invoice, sources)]));
}

export function invoiceStatuses(): Map<string, InvoiceStatus> {
  return new Map([...invoiceSettlements()].map(([order, settlement]) => [order, settlement.status]));
}

export function openIndices(): Set<number> {
  const statuses = invoiceStatuses();
  return new Set(ctx().vault.data.invoices.filter((invoice) => isOpen(statuses.get(invoice.order) ?? "awaiting")).map((invoice) => invoice.index));
}

function historyTargets(): AddressesByNetwork {
  const data = ctx().vault.data;
  const targets: AddressesByNetwork = new Map();
  const add = (network: string, entry: WatchedAddress): void => {
    const list = targets.get(network) ?? [];
    if (!list.some((existing) => existing.address === entry.address)) list.push(entry);
    targets.set(network, list);
  };
  const used = new Map(Object.entries(data.seen).map(([network, list]) => [network, [...list]]));
  for (const row of data.scan?.rows ?? []) if (isFunded(row)) used.set(row.network, [...(used.get(row.network) ?? []), { index: row.index, address: row.address }]);
  for (const [network, list] of used) for (const entry of list.sort((left, right) => right.index - left.index).slice(0, LISTED_ADDRESSES)) add(network, entry);
  const now = Date.now();
  for (const invoice of data.invoices) {
    if (!worthReading(invoice, now)) continue;
    for (const [network, address] of Object.entries(invoice.addresses)) add(network, { index: invoice.index, address });
  }
  return targets;
}

/** Paid requests are written down, so that they stay paid when their payment is no longer among what is read. */
function keepPaid(): void {
  const { data } = ctx().vault;
  const settlements = invoiceSettlements();
  data.invoices = data.invoices.map((invoice) => {
    const settlement = settlements.get(invoice.order);
    return settlement ? rememberPaid(invoice, settlement, Date.now()) : invoice;
  });
}

export interface RefreshProgress {
  (message: string): void;
}

export async function refresh(progress: RefreshProgress = () => {}): Promise<void> {
  const context = ctx();
  const keys = context.vault.data.keys;
  if (!keys || context.refreshing) return;
  context.refreshing = true;
  changed();
  try {
    progress("Reading prices");
    context.prices = await loadPrices().catch(() => null);
    const requested = invoiceIndices(context.vault.data.invoices);
    let left = context.networks.filter((network) => !network.receiveOnly && watches(keys, network)).length;
    progress(`Reading balances on ${left} networks`);
    const scan = await scanBalances({
      keys,
      networks: context.networks,
      settings: context.vault.data.settings,
      alwaysInclude: (network) => [...new Set([...requested, ...(context.vault.data.seen[network.id] ?? []).map(({ index }) => index)])],
      onProgress: (network, rows) => {
        progress(`${network.label} read, ${(left -= 1)} to go`);
        context.arrived.set(network.id, rows);
        changed();
      },
    });
    if (current !== context) return;
    context.vault.data.scan = scan;
    context.arrived.clear();
    for (const row of scan.rows) {
      if (!isFunded(row)) continue;
      const list = (context.vault.data.seen[row.network] ??= []);
      if (!list.some((entry) => entry.address === row.address)) list.push({ index: row.index, address: row.address });
    }
    progress("Reading transaction history");
    const networks: Record<string, NetworkConfig> = Object.fromEntries(context.networks.map((network) => [network.id, { ...network, explorer: network.explorer ?? {} }]));
    context.history = await fetchHistory({ networks, targets: historyTargets() }).catch((error: unknown) => ({
      rows: [],
      failures: [`History: ${error instanceof Error ? error.message : String(error)}`],
      scannedAt: new Date().toISOString(),
    }));
    if (current !== context) return;
    const monero = context.networks.find((network) => network.kind === "MONERO");
    if (monero && keys.monero) {
      changed();
      const settled = invoiceSettlements();
      const read = await readMonero(monero, context.vault.data, (invoice) => settled.get(invoice.order)?.status === STATUS.PAID, (blocks) => progress(`Reading Monero, ${blocks} blocks left`), save);
      if (current !== context) return;
      context.history = { ...context.history, rows: newestFirst([...context.history.rows, ...read.rows]), failures: [...context.history.failures, ...read.failures] };
      context.notes = read.notes;
    }
    if (current !== context) return;
    keepPaid();
    save();
  } finally {
    context.arrived.clear();
    context.refreshing = false;
    changed();
  }
}

export function watchOnPhone(): void {
  if (!watcher()) return;
  const { env, networks, vault } = ctx();
  const { keys } = vault.data;
  const now = Date.now();
  const requests: WatchedRequest[] = vault.data.invoices
    .filter((invoice) => invoice.chainEnv === env && openIndices().has(invoice.index) && now - invoice.createdAt < WATCH_MS)
    .map((invoice) => ({
      order: invoice.order,
      label: invoice.label,
      mainnet: env === "mainnet",
      ...(keys?.monero && invoice.addresses["MONERO"] ? { monero: { watch: keys.monero, index: invoice.index, createdAt: invoice.createdAt } } : {}),
      until: Math.min(invoice.expiresAt ?? invoice.createdAt + WATCH_MS, invoice.createdAt + WATCH_MS),
      rails: Object.entries(invoice.addresses).flatMap(([id, address]) => {
        const network = networks.find((item) => item.id === id);
        const assets = network?.assets.filter((asset) => !invoice.coin || asset === invoice.coin || (invoice.cardFloor && id === "POLYGON" && asset === "USDC")) ?? [];
        return assets.map((asset) => ({ network: id, asset, address, ...(id === "SOLANA" && invoice.reference ? { reference: invoice.reference } : {}) }));
      }),
    }));
  syncWatch(requests);
}
