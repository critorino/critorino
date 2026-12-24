import { HOSTED_CARD_API, HOSTED_RAMP_API, HOSTED_SWAP_API, isSafeAddress, serviceSetting } from "@critorino/core/services";
import { checksumProblem } from "@critorino/core/evm-address";
import { fetchRates } from "@critorino/core/prices";
import { isOrderReference } from "@critorino/core/paylink";
import { chainEnvFrom, isCheckoutPath, MAX_BODY_BYTES, overridesFrom, readShortLink, SelfhostError, switchFrom } from "@critorino/core/selfhost";

export interface Env {
  ORDERS?: KVNamespace;
  CRITORINO_CHAIN_ENV?: string;
  CRITORINO_CHECKOUT_ONLY?: string;
  CRITORINO_PUBLIC_URL?: string;
  CRITORINO_CARD_API?: string;
  CRITORINO_SWAP_API?: string;
  CRITORINO_RAMP_API?: string;
  CRITORINO_ACCESS_TEAM?: string;
  CRITORINO_ACCESS_AUD?: string;
  CRITORINO_ALLOW_UNPROTECTED?: string;
  CRITORINO_PRICE_TTL_SECONDS?: string;
  [name: string]: unknown;
}

const HEADERS = { "x-content-type-options": "nosniff", "referrer-policy": "no-referrer", "x-frame-options": "DENY" };

const json = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), { status, headers: { ...HEADERS, "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const fail = (status: number, message: string): Response => json(status, { error: message });
const notFound = (): Response => new Response("Not found", { status: 404, headers: { ...HEADERS, "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

function cardApi(env: Env): string | null {
  return serviceSetting(env.CRITORINO_CARD_API, HOSTED_CARD_API);
}

function swapApi(env: Env): string | null {
  return serviceSetting(env.CRITORINO_SWAP_API, HOSTED_SWAP_API);
}

function rampApi(env: Env): string | null {
  return serviceSetting(env.CRITORINO_RAMP_API, HOSTED_RAMP_API);
}

function publicUrl(env: Env): string | null {
  const raw = env.CRITORINO_PUBLIC_URL?.trim();
  return raw && isSafeAddress(raw) ? raw.replace(/\/+$/, "") : null;
}

function base64UrlBytes(text: string): Uint8Array<ArrayBuffer> {
  const padded = text.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded + "=".repeat((4 - (padded.length % 4)) % 4)), (char) => char.charCodeAt(0));
}

async function accessAllowed(request: Request, env: Env): Promise<boolean> {
  if (env.CRITORINO_ALLOW_UNPROTECTED === "1") return true;
  const team = env.CRITORINO_ACCESS_TEAM?.trim();
  const audience = env.CRITORINO_ACCESS_AUD?.trim();
  const token = request.headers.get("cf-access-jwt-assertion");
  if (!team || !audience || !token) return false;
  const [header, payload, signature] = token.split(".");
  if (!header || !payload || !signature) return false;
  try {
    const head = JSON.parse(new TextDecoder().decode(base64UrlBytes(header))) as { kid?: string; alg?: string };
    const claims = JSON.parse(new TextDecoder().decode(base64UrlBytes(payload))) as { aud?: string | string[]; exp?: number; iss?: string };
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    const issuer = `https://${team}.cloudflareaccess.com`;
    if (head.alg !== "RS256" || !audiences.includes(audience) || claims.iss !== issuer || !claims.exp || claims.exp * 1000 < Date.now()) return false;
    const certs = (await (await fetch(`${issuer}/cdn-cgi/access/certs`)).json()) as { keys?: (JsonWebKey & { kid?: string })[] };
    const jwk = certs.keys?.find((key) => key.kid === head.kid);
    if (!jwk) return false;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    return await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64UrlBytes(signature), new TextEncoder().encode(`${header}.${payload}`));
  } catch {
    return false;
  }
}

const FAILED_SECONDS = 15;

async function prices(env: Env, waitUntil: (promise: Promise<unknown>) => void): Promise<Response> {
  const cacheKey = new Request("https://prices.critorino.invalid/v2");
  const cache = (caches as unknown as { default: Cache }).default;
  const cached = await cache.match(cacheKey);
  if (cached) return json(200, await cached.json());
  const rates = await fetchRates((url) => fetch(url, { headers: { "user-agent": "critorino-server" }, signal: AbortSignal.timeout(6_000) }));
  const found = Object.keys(rates).length > 0;
  const body = { rates: found ? rates : { USDC: 1, USDT: 1 }, source: found ? "live" : "fallback", updatedAt: new Date().toISOString(), error: found ? null : "No price service answered." };
  const seconds = found ? Math.max(30, Number(env.CRITORINO_PRICE_TTL_SECONDS) || 60) : FAILED_SECONDS;
  waitUntil(cache.put(cacheKey, new Response(JSON.stringify(body), { headers: { "cache-control": `max-age=${seconds}` } })));
  return json(200, body);
}

async function createOrder(request: Request, env: Env): Promise<Response> {
  if (!(await accessAllowed(request, env))) return fail(403, "Creating payment links needs the console's Cloudflare Access login.");
  if (!env.ORDERS) return fail(503, "Short links need a KV namespace bound as ORDERS.");
  const text = await request.text();
  if (text.length > MAX_BODY_BYTES) return fail(400, "Payload too large.");
  let encoded: unknown;
  try {
    encoded = (JSON.parse(text) as { encoded?: unknown }).encoded;
  } catch {
    return fail(400, "The body must be JSON.");
  }
  try {
    const now = Date.now();
    const link = readShortLink(encoded, now);
    const ttlSeconds = Math.max(60, Math.ceil((link.expiresAt - now) / 1000));
    await env.ORDERS.put(link.order, String(encoded), { expirationTtl: ttlSeconds, metadata: { expiresAt: link.expiresAt } });
    return json(200, { order: link.order, expiresAt: link.expiresAt, path: `/pay/${link.order}` });
  } catch (error) {
    return fail(400, error instanceof SelfhostError ? error.message : "That payment link could not be stored.");
  }
}

async function readOrder(order: string, env: Env): Promise<Response> {
  const gone = (): Response => fail(404, "This payment link is no longer available. It may have expired, or the seller's server may have restarted.");
  if (!env.ORDERS || !isOrderReference(order)) return gone();
  const { value, metadata } = await env.ORDERS.getWithMetadata<{ expiresAt?: number }>(order);
  if (value === null || (metadata?.expiresAt ?? Infinity) <= Date.now()) return gone();
  return json(200, { encoded: value });
}

export const onRequest: PagesFunction<Env> = async ({ request, env, waitUntil, next }) => {
  const path = new URL(request.url).pathname;
  const method = request.method;
  // The public site has a page at /api; everything under it belongs to this function.
  if (method === "GET" && /^\/api\/?$/.test(path)) return next();
  let overrides, chainEnv, checkoutOnly;
  try {
    checkoutOnly = switchFrom("CRITORINO_CHECKOUT_ONLY", env.CRITORINO_CHECKOUT_ONLY);
    if (checkoutOnly && !isCheckoutPath(path, method)) return notFound();
    chainEnv = chainEnvFrom(env.CRITORINO_CHAIN_ENV);
    overrides = overridesFrom(env, checksumProblem);
  } catch (error) {
    return fail(500, error instanceof Error ? error.message : String(error));
  }
  if (method === "GET" && path === "/api/health") return json(200, { ok: true, chainEnv, role: "treasury-console" });
  if (method === "GET" && path === "/api/config") {
    return json(200, { chainEnv, isMainnet: chainEnv === "mainnet", basePath: "", publicUrl: publicUrl(env), console: !checkoutOnly, cardApi: cardApi(env), swapApi: swapApi(env), rampApi: rampApi(env), networks: overrides });
  }
  if (method === "GET" && path === "/api/prices") return prices(env, waitUntil);
  if (method === "POST" && path === "/api/orders") return createOrder(request, env);
  const order = path.match(/^\/api\/orders\/([^/]+)$/)?.[1];
  if (method === "GET" && order) return readOrder(order, env);
  return fail(404, "This server answers /api/config, /api/prices, /api/health and /api/orders.");
};
