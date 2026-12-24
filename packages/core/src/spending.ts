import { argon2idAsync } from "@noble/hashes/argon2";

import { VaultError, fromBase64, openWithKey, sealWithKey, toBase64, type SealedVault } from "./vault.ts";

/* Rules for spending keys kept on a computer: a password of their own, a daily limit, and care with addresses. The phone
   app has the same rules in SavedKeys.java and Recipients.java. */

export const MIN_SPENDING_PASSWORD = 10;
/** 64 MiB and two passes: about two seconds for each guess. */
const COST = { m: 65_536, t: 2, p: 1 } as const;
const FREE_TRIES = 3;
const LONGEST_WAIT_MS = 5 * 60_000;

export interface SealedKeys {
  v: 1;
  families: string[];
  mainnet: boolean;
  /** Most that can be sent in a day, in cents. */
  limit: number;
  cost: { m: number; t: number; p: number };
  salt: string;
  sealed: SealedVault;
}

export interface Tries {
  failed: number;
  waitUntil: number;
}

/** Sealed together with the keys, so the limit cannot be raised by editing what is stored. */
const facts = ({ families, mainnet, limit }: Pick<SealedKeys, "families" | "mainnet" | "limit">): string => `${families.join(",")}|${mainnet}|${limit}`;

async function keyFor(password: string, salt: Uint8Array<ArrayBuffer>, cost: SealedKeys["cost"]): Promise<CryptoKey> {
  const raw = await argon2idAsync(password.normalize("NFKC"), salt, { ...cost, dkLen: 32 });
  const key = await crypto.subtle.importKey("raw", new Uint8Array(raw), "AES-GCM", false, ["encrypt", "decrypt"]);
  raw.fill(0);
  return key;
}

export async function sealKeys(secret: string, about: Pick<SealedKeys, "families" | "mainnet" | "limit">, password: string): Promise<SealedKeys> {
  if (password.length < MIN_SPENDING_PASSWORD) throw new VaultError(`Use at least ${MIN_SPENDING_PASSWORD} characters.`);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await keyFor(password, salt, COST);
  return { v: 1, ...about, cost: COST, salt: toBase64(salt), sealed: await sealWithKey(secret, key, "passphrase", null, facts(about)) };
}

export async function openKeys(kept: SealedKeys, password: string): Promise<string> {
  const key = await keyFor(password, fromBase64(kept.salt), kept.cost);
  try {
    return await openWithKey(kept.sealed, key, facts(kept));
  } catch {
    throw new VaultError("The password is wrong.");
  }
}

export function parseSealedKeys(text: string | null): SealedKeys | null {
  if (!text) return null;
  try {
    const kept = JSON.parse(text) as SealedKeys;
    const whole = kept.v === 1 && Array.isArray(kept.families) && typeof kept.mainnet === "boolean" && Number.isSafeInteger(kept.limit) && kept.limit > 0
      && kept.cost.m >= COST.m && kept.cost.t >= 1 && kept.cost.p >= 1 && typeof kept.salt === "string" && typeof kept.sealed?.data === "string";
    return whole ? kept : null;
  } catch {
    return null;
  }
}

/** After three wrong passwords each one waits twice as long as the last. */
export function afterWrong(tries: Tries, now: number): Tries {
  const failed = tries.failed + 1;
  return { failed, waitUntil: failed < FREE_TRIES ? 0 : now + Math.min(LONGEST_WAIT_MS, 2 ** (failed - FREE_TRIES) * 5_000) };
}

export interface Spent {
  day: string;
  cents: number;
}

export const dayOf = (now: Date): string => `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
export const leftToday = (limit: number, spent: Spent | null, today: string): number => Math.max(0, limit - (spent?.day === today ? spent.cents : 0));
export const centsUp = (usd: number): number => Math.ceil(Math.round(usd * 1e6) / 1e4);

/** Only 0x and bc1 addresses mean the same in capitals. */
const sameAddress = (a: string, b: string): boolean => (/^(0x|bc1|tb1)/i.test(a) ? a.toLowerCase() === b.toLowerCase() : a === b);
const ends = (address: string): string => {
  const body = address.toLowerCase().replace(/^(0x|bc1|tb1)/, "");
  return body.slice(0, 4) + body.slice(-4);
};

/** Whether an address was used before. A stranger that starts and ends like one that was is how address-swapping scams work. */
export function recipientCheck(known: readonly string[], address: string): { state: "known" | "new" } | { state: "alike"; other: string } {
  if (known.some((entry) => sameAddress(entry, address))) return { state: "known" };
  const other = known.find((entry) => ends(entry) === ends(address));
  return other ? { state: "alike", other } : { state: "new" };
}
