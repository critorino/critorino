import { HOSTED_CARD_API, HOSTED_RAMP_API, HOSTED_SWAP_API, servedService } from "@critorino/core/services";
import { linkOrigin, type LinkHome, type LinkOrigin } from "@critorino/core/link-home";
import { networksFor, type ChainEnv, type Network } from "@critorino/core/networks";
import { fetchRates } from "@critorino/core/prices";
import { f } from "./page-language.ts";

export const BASE = window.location.pathname.replace(/(?:\/es)?\/(?:pay|request|buy|swap)(?:\.html)?(?:\/[^/]*)?\/?$/, "").replace(/\/(index\.html)?$/, "");

/** The payments API this site was built for, or nothing on a self-hosted copy. */
export const HOSTED_API = document.querySelector<HTMLMetaElement>('meta[name="critorino-api"]')?.content.replace(/\/+$/, "") ?? "";

export const apiUrl = (path: string): string => `${BASE}${path}`;

export async function fetchJson<T>(url: string, init: RequestInit = {}, timeoutMs = 10_000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const body = (await response.json().catch(() => ({}))) as T & { error?: string };
    if (!response.ok) throw new Error(body.error || f("Request failed with {status}.", { status: response.status }));
    return body;
  } finally {
    window.clearTimeout(timer);
  }
}

export interface ServedConfig {
  chainEnv: ChainEnv;
  publicUrl?: string | null;
  tunnel?: boolean;
  /** Whether this server can open a temporary public address by itself. */
  canTunnel?: boolean;
  /** True where the person's own console lives: their server, their computer. */
  console?: boolean;
  cardApi?: string | null;
  swapApi?: string | null;
  rampApi?: string | null;
  /** Only in the programs people download: their version, and the site that knows the newest one. */
  updates?: { version: string; site: string } | null;
  networks: Record<string, { rpcUrls?: string[]; tokens?: Record<string, string | null> }>;
}

export interface SiteConfig {
  env: ChainEnv;
  networks: Network[];
  served: boolean;
  publicUrl: string | null;
  tunnel: boolean;
  canTunnel: boolean;
  cardApi: string | null;
  swapApi: string | null;
  rampApi: string | null;
}

export class EnvironmentMismatch extends Error {
  override name = "EnvironmentMismatch";
}

export function cardApiFrom(served: ServedConfig | null): string | null {
  return served ? servedService(served.cardApi) : HOSTED_CARD_API;
}

export function swapApiFrom(served: ServedConfig | null): string | null {
  return served ? servedService(served.swapApi) : HOSTED_SWAP_API;
}

export function rampApiFrom(served: ServedConfig | null): string | null {
  return served ? servedService(served.rampApi) : HOSTED_RAMP_API;
}

export function linkHomeFor(settings: { linkHome: LinkHome; checkoutUrl: string | null }, site: { publicUrl: string | null; served: boolean; env: ChainEnv }): LinkOrigin {
  return linkOrigin({ choice: settings.linkHome, own: settings.checkoutUrl, publicUrl: site.publicUrl, page: `${window.location.origin}${BASE}`, served: site.served, mainnet: site.env === "mainnet" });
}

export async function servedConfig(): Promise<ServedConfig | null> {
  try {
    return await fetchJson<ServedConfig>(apiUrl("/api/config"), {}, 5_000);
  } catch {
    return null;
  }
}

export async function loadNetworks(env: ChainEnv, preloaded?: ServedConfig | null): Promise<SiteConfig> {
  const served = preloaded === undefined ? await servedConfig() : preloaded;
  if (served && served.chainEnv !== env) {
    // The hosted site also opens practice payments, marked as such: whoever learns here has no second site to run.
    if (HOSTED_API && env === "testnet") return { env, networks: networksFor(env), served: false, publicUrl: null, tunnel: false, canTunnel: false, cardApi: null, swapApi: null, rampApi: null };
    throw new EnvironmentMismatch("environment");
  }
  const rpcUrls: Record<string, string[]> = {};
  const tokens: Record<string, Record<string, string>> = {};
  for (const [id, entry] of Object.entries(served?.networks ?? {})) {
    if (entry.rpcUrls?.length) rpcUrls[id] = entry.rpcUrls;
    const configured = Object.entries(entry.tokens ?? {}).filter((pair): pair is [string, string] => Boolean(pair[1]));
    if (configured.length) tokens[id] = Object.fromEntries(configured);
  }
  const publicUrl = typeof served?.publicUrl === "string" && /^https?:\/\//.test(served.publicUrl) ? served.publicUrl.replace(/\/+$/, "") : null;
  return { env, networks: networksFor(env, { rpcUrls, tokens }), served: served !== null, publicUrl, tunnel: served?.tunnel === true, canTunnel: served?.canTunnel === true, cardApi: cardApiFrom(served ?? null), swapApi: swapApiFrom(served ?? null), rampApi: rampApiFrom(served ?? null) };
}

export interface Prices {
  rates: Record<string, number>;
  live: boolean;
}

/** A price older than this is not used for a coin that moves. */
const FRESH_MS = 10 * 60 * 1000;
const DOLLAR_COINS = ["USDC", "USDT"];

/** Prices from the server, or straight from the price services when it has none of now. Dollar coins go on without them. */
export async function loadPrices(): Promise<Prices> {
  const served = await fetchJson<{ rates?: Record<string, number>; source?: string; updatedAt?: string }>(apiUrl("/api/prices"), {}, 8_000).catch(() => null);
  const known = served?.rates ?? {};
  const old = served?.updatedAt ? Date.now() - Date.parse(served.updatedAt) > FRESH_MS : false;
  if (Object.keys(known).length && served?.source !== "fallback" && !old) return { rates: known, live: true };
  const rates = await fetchRates((url) => fetch(url, { referrerPolicy: "no-referrer", credentials: "omit", signal: AbortSignal.timeout(8_000) }));
  if (Object.keys(rates).length) return { rates, live: true };
  const steady = Object.fromEntries(DOLLAR_COINS.flatMap((coin) => (known[coin] ? [[coin, known[coin]]] : [])));
  if (!Object.keys(steady).length) throw new Error("Live prices are unavailable right now. Try again in a moment.");
  return { rates: steady, live: false };
}
