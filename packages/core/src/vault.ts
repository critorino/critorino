export const VAULT_VERSION = 2;
export const PBKDF2_ITERATIONS = 600_000;
/** More than this in a backup file is not a vault of ours: it would only freeze the page. */
const MOST_ITERATIONS = 10_000_000;
export const MIN_PASSPHRASE_LENGTH = 10;

const ASSOCIATED_DATA = new TextEncoder().encode("critorino-vault-v2");

export type Protection = "passphrase" | "device";

export interface SealedVault {
  v: typeof VAULT_VERSION;
  protection: Protection;
  kdf: { name: "PBKDF2"; hash: "SHA-256"; iterations: number; salt: string } | null;
  iv: string;
  data: string;
}

export class VaultError extends Error {
  override name = "VaultError";
}

export function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function fromBase64(text: string): Uint8Array<ArrayBuffer> {
  const binary = atob(text);
  const bytes = new Uint8Array(binary.length);
  for (let position = 0; position < binary.length; position += 1) bytes[position] = binary.charCodeAt(position);
  return bytes;
}

function randomBytes(length: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(length));
}

export function passphraseProblem(passphrase: string): string | null {
  if (passphrase.length < MIN_PASSPHRASE_LENGTH) return `Use at least ${MIN_PASSPHRASE_LENGTH} characters.`;
  return null;
}

export async function keyFromPassphrase(passphrase: string, salt: Uint8Array<ArrayBuffer>, iterations: number): Promise<CryptoKey> {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase.normalize("NFKC")), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function newDeviceKey(): Promise<CryptoKey> {
  return crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
}

/** `about` is anything stored in the open that must not change without the key noticing. */
const bound = (about: string): Uint8Array<ArrayBuffer> => (about ? new TextEncoder().encode(`critorino-vault-v2|${about}`) : ASSOCIATED_DATA);

async function encrypt(plaintext: string, key: CryptoKey, about = ""): Promise<{ iv: string; data: string }> {
  const iv = randomBytes(12);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: bound(about) }, key, new TextEncoder().encode(plaintext));
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(sealed)) };
}

export async function sealWithPassphrase(plaintext: string, passphrase: string, iterations = PBKDF2_ITERATIONS): Promise<SealedVault> {
  const problem = passphraseProblem(passphrase);
  if (problem) throw new VaultError(problem);
  const salt = randomBytes(16);
  const key = await keyFromPassphrase(passphrase, salt, iterations);
  return { v: VAULT_VERSION, protection: "passphrase", kdf: { name: "PBKDF2", hash: "SHA-256", iterations, salt: toBase64(salt) }, ...(await encrypt(plaintext, key)) };
}

export async function sealWithKey(plaintext: string, key: CryptoKey, protection: Protection, kdf: SealedVault["kdf"] = null, about = ""): Promise<SealedVault> {
  return { v: VAULT_VERSION, protection, kdf, ...(await encrypt(plaintext, key, about)) };
}

export async function unlockKey(vault: SealedVault, passphrase: string): Promise<CryptoKey> {
  if (!vault.kdf) throw new VaultError("This vault is not protected by a passphrase.");
  return keyFromPassphrase(passphrase, fromBase64(vault.kdf.salt), vault.kdf.iterations);
}

export async function openWithKey(vault: SealedVault, key: CryptoKey, about = ""): Promise<string> {
  try {
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: fromBase64(vault.iv), additionalData: bound(about) },
      key,
      fromBase64(vault.data),
    );
    return new TextDecoder().decode(plain);
  } catch {
    throw new VaultError(vault.protection === "passphrase" ? "The passphrase is wrong, or the vault was changed." : "This browser's key no longer opens the vault.");
  }
}

export function parseSealedVault(raw: unknown): SealedVault {
  const value = typeof raw === "string" ? (JSON.parse(raw) as unknown) : raw;
  const candidate = value as Partial<SealedVault> | null;
  const kdf = candidate?.kdf;
  const kdfOk = kdf === null
    || (typeof kdf === "object" && kdf?.name === "PBKDF2" && kdf.hash === "SHA-256" && Number.isSafeInteger(kdf.iterations) && kdf.iterations >= 100_000 && kdf.iterations <= MOST_ITERATIONS && typeof kdf.salt === "string");
  if (
    candidate?.v !== VAULT_VERSION
    || (candidate.protection !== "passphrase" && candidate.protection !== "device")
    || !kdfOk
    || (candidate.protection === "passphrase" && kdf === null)
    || typeof candidate.iv !== "string"
    || typeof candidate.data !== "string"
  ) {
    throw new VaultError("This is not a Critorino vault file.");
  }
  return candidate as SealedVault;
}
