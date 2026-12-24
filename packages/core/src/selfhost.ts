import type { ChainEnv } from "./networks.ts";
import { isOrderReference } from "./paylink.ts";
import { isSafeAddress } from "./services.ts";

export const DEFAULT_LINK_TTL_MS = 24 * 60 * 60 * 1000;
export const MAX_BODY_BYTES = 64 * 1024;

export class SelfhostError extends Error {
  override name = "SelfhostError";
}

/** A mistyped test network must not take real money. */
export function chainEnvFrom(raw: string | undefined): ChainEnv {
  const value = raw?.trim().toLowerCase() || "mainnet";
  if (value !== "mainnet" && value !== "testnet") throw new SelfhostError(`CRITORINO_CHAIN_ENV must be mainnet or testnet, got "${raw}".`);
  return value;
}

/** On or off. Anything else is refused, because a mistyped word could leave open what was meant to be closed. */
export function switchFrom(name: string, raw: string | undefined): boolean {
  const value = raw?.trim().toLowerCase() || "off";
  if (["on", "true", "yes", "1"].includes(value)) return true;
  if (["off", "false", "no", "0"].includes(value)) return false;
  throw new SelfhostError(`${name} must be 1 or 0, got "${raw}".`);
}

export interface ShortLink {
  order: string;
  expiresAt: number;
}

function fromBase64Url(encoded: string): string {
  if (!/^[A-Za-z0-9_-]+=*$/.test(encoded)) throw new SelfhostError("That payload is not valid base64url.");
  const padded = encoded.replace(/=+$/, "").replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded + "=".repeat((4 - (padded.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(binary, (char) => char.charCodeAt(0)));
}

export function readShortLink(encoded: unknown, now: number): ShortLink {
  if (typeof encoded !== "string" || !encoded) throw new SelfhostError("An encoded payload is required.");
  let payload: unknown;
  try {
    payload = JSON.parse(fromBase64Url(encoded));
  } catch (error) {
    if (error instanceof SelfhostError) throw error;
    throw new SelfhostError("That payload is not valid JSON.");
  }
  const record = (payload ?? {}) as Record<string, unknown>;
  const order = record["o"];
  if (typeof order !== "string" || !isOrderReference(order)) throw new SelfhostError("That is not a valid order number.");
  const deadline = record["e"];
  let expiresAt: number;
  if (deadline === undefined || deadline === null) expiresAt = now + DEFAULT_LINK_TTL_MS;
  else if (typeof deadline === "number" && Number.isSafeInteger(deadline) && deadline >= 0) expiresAt = deadline;
  else throw new SelfhostError("The deadline must be a whole number of milliseconds.");
  if (expiresAt <= now) throw new SelfhostError("That payment link has already expired.");
  return { order, expiresAt };
}

export interface NetworkOverride {
  rpcUrls?: string[];
  tokens?: Record<string, string>;
}

export function overridesFrom(env: Readonly<Record<string, unknown>>, checksumProblem: (address: string) => string | null): Record<string, NetworkOverride> {
  const overrides: Record<string, NetworkOverride> = {};
  const problems: string[] = [];
  const upper = /^[A-Z0-9]+$/;
  for (const [name, raw] of Object.entries(env)) {
    if (typeof raw !== "string" || !name.startsWith("CRITORINO_") || !raw.trim()) continue;
    const parts = name.slice("CRITORINO_".length).split("_");
    const value = raw.trim();
    if (parts.length === 2 && parts[1] === "RPC" && upper.test(parts[0] ?? "")) {
      const urls = value.split(",").map((url) => url.trim()).filter(Boolean);
      const bad = urls.find((url) => !isSafeAddress(url));
      if (bad) problems.push(`${name}: ${bad} must start with https:// (plain http only to this computer, for testing)`);
      (overrides[parts[0] ?? ""] ??= {}).rpcUrls = urls;
    } else if (parts.length === 3 && parts[2] === "TOKEN" && upper.test(parts[0] ?? "") && upper.test(parts[1] ?? "")) {
      const problem = value.startsWith("0x") ? checksumProblem(value) : null;
      if (problem) problems.push(`${name}: ${problem}`);
      ((overrides[parts[0] ?? ""] ??= {}).tokens ??= {})[parts[1] ?? ""] = value;
    }
  }
  if (problems.length) throw new SelfhostError(`A wrong contract or endpoint silently loses funds: ${problems.join("; ")}`);
  return overrides;
}

export function isCheckoutPath(path: string, method: string): boolean {
  if (path === "/api/config" || path === "/api/prices" || path === "/api/health") return true;
  if (path.startsWith("/api/orders/")) return method === "GET" && !path.slice("/api/orders/".length).includes("/");
  return false;
}
