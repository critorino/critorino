import type { MoneroWatch } from "@critorino/chains/monero";
import type { MoneroProgress } from "@critorino/chains/monero-watch";
import type { LinkHome } from "@critorino/core/link-home";
import type { Invoice } from "@critorino/core/invoices";
import { normaliseStoredInvoice } from "@critorino/core/invoices";
import type { PayoutList, PayoutRun } from "@critorino/core/payouts";
import type { Spent } from "@critorino/core/spending";
import {
  newDeviceKey,
  openWithKey,
  parseSealedVault,
  sealWithKey,
  sealWithPassphrase,
  unlockKey,
  type Protection,
  type SealedVault,
} from "@critorino/core/vault";

export interface WatchKeys {
  evmXpub: string;
  tronXpub: string;
  btcXpub: string;
  solAddresses?: string[];
  /** Reads what arrives in Monero and cannot spend it. */
  monero?: MoneroWatch;
  mainnet: boolean;
  firstIndex: number;
  addedAt: number;
}

export interface AddressBalance {
  network: string;
  index: number;
  address: string;
  assets: Record<string, string | null>;
}

export interface ScanResult {
  at: number;
  rows: AddressBalance[];
  depth: Record<string, number>;
  failures: string[];
}

export interface VaultSettings {
  allocation: "fresh" | "pool";
  poolSize: number;
  gapLimit: number;
  maxDepth: number;
  checkoutUrl: string | null;
  linkHome: LinkHome;
}

export interface VaultData {
  keys: WatchKeys | null;
  invoices: Invoice[];
  seen: Record<string, { index: number; address: string }[]>;
  scan: ScanResult | null;
  settings: VaultSettings;
  /** Addresses this wallet has sent to, to notice a new one and one that only looks like an old one. */
  recipients: string[];
  payoutLists: PayoutList[];
  payoutRuns: PayoutRun[];
  /** How far the Monero blocks were read, and what arrived. */
  monero: MoneroProgress | null;
  /** What a saved key has sent today, for its daily limit. */
  spent: Spent | null;
  /** The API key that sends payouts on a later day. */
  payoutKey: string | null;
}

export const DEFAULT_SETTINGS: VaultSettings = { allocation: "fresh", poolSize: 20, gapLimit: 20, maxDepth: 1000, checkoutUrl: null, linkHome: "auto" };

export function emptyVault(): VaultData {
  return { keys: null, invoices: [], seen: {}, scan: null, settings: { ...DEFAULT_SETTINGS }, recipients: [], payoutLists: [], payoutRuns: [], monero: null, spent: null, payoutKey: null };
}

const VAULT_KEY = "critorino.vault.v2";
const DB_NAME = "critorino";
const DB_STORE = "keys";
const DEVICE_KEY = "vault";

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(DB_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB is unavailable."));
  });
}

async function withStore<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(DB_STORE, mode).objectStore(DB_STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed."));
    });
  } finally {
    db.close();
  }
}

export function storedVault(): SealedVault | null {
  const raw = localStorage.getItem(VAULT_KEY);
  return raw ? parseSealedVault(raw) : null;
}

export interface OpenVault {
  data: VaultData;
  key: CryptoKey;
  protection: Protection;
  kdf: SealedVault["kdf"];
}

function parseData(text: string): VaultData {
  const raw = JSON.parse(text) as Partial<VaultData>;
  return {
    keys: raw.keys ?? null,
    invoices: (raw.invoices ?? []).map(normaliseStoredInvoice).filter((entry): entry is Invoice => entry !== null),
    seen: raw.seen ?? {},
    scan: raw.scan ?? null,
    settings: { ...DEFAULT_SETTINGS, linkHome: raw.settings?.checkoutUrl ? "own" : "auto", ...raw.settings },
    recipients: raw.recipients ?? [],
    payoutLists: raw.payoutLists ?? [],
    payoutRuns: raw.payoutRuns ?? [],
    monero: raw.monero ?? null,
    spent: raw.spent ?? null,
    payoutKey: raw.payoutKey ?? null,
  };
}

export async function openWithPassphrase(passphrase: string): Promise<OpenVault> {
  const vault = storedVault();
  if (!vault) throw new Error("There is no vault in this browser.");
  const key = await unlockKey(vault, passphrase);
  return { data: parseData(await openWithKey(vault, key)), key, protection: "passphrase", kdf: vault.kdf };
}

export async function openWithDevice(): Promise<OpenVault> {
  const vault = storedVault();
  if (!vault) throw new Error("There is no vault in this browser.");
  const key = await withStore<CryptoKey | undefined>("readonly", (store) => store.get(DEVICE_KEY));
  if (!key) throw new Error("This browser no longer holds the key for its vault. Restore from a backup file.");
  return { data: parseData(await openWithKey(vault, key)), key, protection: "device", kdf: null };
}

/** What is stored now. Another tab may have changed it since this one opened it. */
export async function readAgain(open: OpenVault): Promise<OpenVault> {
  const stored = storedVault();
  if (!stored) return open;
  try {
    return { ...open, data: parseData(await openWithKey(stored, open.key)) };
  } catch {
    // Another wallet's vault, left by a tab that was still open.
    await saveVault(open);
    return open;
  }
}

export async function createVault(data: VaultData, protection: Protection, passphrase: string): Promise<OpenVault> {
  if (protection === "passphrase") {
    const sealed = await sealWithPassphrase(JSON.stringify(data), passphrase);
    localStorage.setItem(VAULT_KEY, JSON.stringify(sealed));
    await withStore("readwrite", (store) => store.delete(DEVICE_KEY)).catch(() => undefined);
    return { data, key: await unlockKey(sealed, passphrase), protection, kdf: sealed.kdf };
  }
  const key = await newDeviceKey();
  await withStore("readwrite", (store) => store.put(key, DEVICE_KEY));
  localStorage.setItem(VAULT_KEY, JSON.stringify(await sealWithKey(JSON.stringify(data), key, "device")));
  return { data, key, protection, kdf: null };
}

export async function saveVault(open: OpenVault): Promise<void> {
  localStorage.setItem(VAULT_KEY, JSON.stringify(await sealWithKey(JSON.stringify(open.data), open.key, open.protection, open.kdf)));
}

export async function destroyVault(): Promise<void> {
  localStorage.removeItem(VAULT_KEY);
  await withStore("readwrite", (store) => store.delete(DEVICE_KEY)).catch(() => undefined);
}

export async function exportBackup(data: VaultData, passphrase: string): Promise<string> {
  return JSON.stringify(await sealWithPassphrase(JSON.stringify(data), passphrase), null, 2);
}

export async function readBackup(text: string, passphrase: string): Promise<VaultData> {
  const sealed = parseSealedVault(text);
  return parseData(await openWithKey(sealed, await unlockKey(sealed, passphrase)));
}

const UI_KEY = "critorino.ui.v1";

export interface UiPrefs {
  theme: "system" | "light" | "dark";
  hideBalances: boolean;
  /** Tell the person when a new version is out. */
  updates: boolean;
}

export function uiPrefs(): UiPrefs {
  try {
    const raw = JSON.parse(localStorage.getItem(UI_KEY) ?? "{}") as Partial<UiPrefs>;
    return { theme: raw.theme === "light" || raw.theme === "dark" ? raw.theme : "system", hideBalances: raw.hideBalances === true, updates: raw.updates !== false };
  } catch {
    return { theme: "system", hideBalances: false, updates: true };
  }
}

export function saveUiPrefs(prefs: UiPrefs): void {
  localStorage.setItem(UI_KEY, JSON.stringify(prefs));
}
