import { newDeviceKey, openWithKey, parseSealedVault, sealWithKey, type SealedVault } from "@critorino/core/vault";

import { withDeviceKeys } from "../lib/device-keys.ts";
import { KEY_PATTERN } from "../lib/hosted-api.ts";

const STORE = "critorino.shop";
const OPEN = "critorino.shop.open";
const DEVICE_KEY = "shop";

interface Saved {
  name: string;
  sealed: SealedVault;
}

export function savedShop(): Saved | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? "null") as Saved | null;
    const sealed = saved && parseSealedVault(saved.sealed);
    return saved && sealed?.protection === "device" ? { name: saved.name, sealed } : null;
  } catch {
    return null;
  }
}

/** Kept encrypted with a key that this browser can use and nothing can copy, so what is stored is worth nothing elsewhere. */
export async function saveShop(key: string, name: string): Promise<void> {
  const lock = await newDeviceKey();
  await withDeviceKeys("readwrite", (store) => store.put(lock, DEVICE_KEY));
  localStorage.setItem(STORE, JSON.stringify({ name, sealed: await sealWithKey(key, lock, "device") } satisfies Saved));
}

export async function openSaved(saved: Saved): Promise<string> {
  const lock = (await withDeviceKeys("readonly", (store) => store.get(DEVICE_KEY))) as CryptoKey | undefined;
  if (!lock) throw new Error("This browser no longer has the key.");
  return openWithKey(saved.sealed, lock);
}

export function forgetShop(): void {
  localStorage.removeItem(STORE);
  void withDeviceKeys("readwrite", (store) => store.delete(DEVICE_KEY)).catch(() => undefined);
}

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
