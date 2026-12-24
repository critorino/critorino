import { openWithKey, parseSealedVault, sealWithPassphrase, unlockKey, type SealedVault } from "@critorino/core/vault";

import { KEY_PATTERN } from "../lib/hosted-api.ts";

const STORE = "critorino.shop";
const OPEN = "critorino.shop.open";

interface Saved {
  name: string;
  live: boolean;
  sealed: SealedVault;
}

export function savedShop(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved | null;
    return saved ? { ...saved, sealed: parseSealedVault(saved.sealed) } : null;
  } catch {
    return null;
  }
}

/** The key can move a shop's money to other addresses, so on this device it is kept only behind a password. */
export async function saveShop(key: string, name: string, live: boolean, password: string): Promise<void> {
  localStorage.setItem(STORE, JSON.stringify({ name, live, sealed: await sealWithPassphrase(key, password) } satisfies Saved));
}

export async function unlockShop(saved: Saved, password: string): Promise<string> {
  return openWithKey(saved.sealed, await unlockKey(saved.sealed, password));
}

export const forgetShop = (): void => localStorage.removeItem(STORE);

/** So that reloading the page does not close the shop. It goes away with the tab. */
export function stayOpen(key: string | null): void {
  try {
    if (key) sessionStorage.setItem(OPEN, key);
    else sessionStorage.removeItem(OPEN);
  } catch {
    // Then the shop closes on reload.
  }
}

export function stillOpen(): string | null {
  try {
    const key = sessionStorage.getItem(OPEN);
    return key && KEY_PATTERN.test(key) ? key : null;
  } catch {
    return null;
  }
}
