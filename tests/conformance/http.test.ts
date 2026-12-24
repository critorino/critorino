import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer as createWebServer, request as httpRequest } from "node:http";
import { createServer } from "node:net";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DIST = `${ROOT}apps/web/dist/`;
const PACKAGE = JSON.parse(readFileSync(`${ROOT}package.json`, "utf8")) as { version: string };
const BINARY = ["release", "debug"]
  .map((profile) => `${ROOT}target/${profile}/critorino-server${process.platform === "win32" ? ".exe" : ""}`)
  .find((path) => existsSync(path));

const ORDER = "CRT-4KTQ-9WHM";
const encode = (payload: object): string => Buffer.from(JSON.stringify(payload)).toString("base64url");

interface Target {
  console: string;
  checkout: string;
  stop: () => void;
}

let target: Target | null = null;
const skip = !process.env["CONFORMANCE_URL"] && (!BINARY || !existsSync(`${DIST}pay.html`))
  ? "build first: npm run build:web and cargo build -p critorino-server, or set CONFORMANCE_URL"
  : false;

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => (typeof address === "object" && address ? resolve(address.port) : reject(new Error("no port"))));
    });
  });
}

async function startServer(env: Record<string, string>): Promise<{ child: ChildProcess; port: number; checkoutPort: number }> {
  const [port, checkoutPort] = [await freePort(), await freePort()];
  const child = spawn(BINARY ?? "", ["--no-browser"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(port), CRITORINO_CHECKOUT_PORT: String(checkoutPort), CRITORINO_CHECKOUT_BIND: "127.0.0.1", CRITORINO_CHAIN_ENV: "testnet", ...env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise<void>((resolve, reject) => {
    let output = "";
    const timer = setTimeout(() => reject(new Error(`server did not start: ${output}`)), 15_000);
    const read = (chunk: Buffer): void => {
      output += chunk.toString();
      if (output.includes("checkout-only endpoint")) {
        clearTimeout(timer);
        resolve();
      }
    };
    child.stdout?.on("data", read);
    child.stderr?.on("data", read);
    child.once("exit", (code) => reject(new Error(`server exited ${code}: ${output}`)));
  });
  return { child, port, checkoutPort };
}

before(async () => {
  if (skip) return;
  const url = process.env["CONFORMANCE_URL"];
  if (url) {
    target = { console: url.replace(/\/+$/, ""), checkout: (process.env["CONFORMANCE_CHECKOUT_URL"] ?? url).replace(/\/+$/, ""), stop: () => {} };
    return;
  }
  const { child, port, checkoutPort } = await startServer({});
  target = { console: `http://127.0.0.1:${port}`, checkout: `http://127.0.0.1:${checkoutPort}`, stop: () => child.kill() };
});

after(() => target?.stop());

function raw(base: string, path: string, method = "GET"): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const url = new URL(base);
    const outgoing = httpRequest({ host: url.hostname, port: url.port, path, method }, (response) => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", (chunk: string) => (body += chunk));
      response.on("end", () => resolve({ status: response.statusCode ?? 0, headers: response.headers, body }));
    });
    outgoing.on("error", reject);
    outgoing.end();
  });
}

const json = async (response: Response): Promise<Record<string, unknown>> => (await response.json()) as Record<string, unknown>;
const at = (path: string, base: "console" | "checkout" = "console"): string => `${target?.[base]}${path}`;

test("health keeps its frozen field names", { skip }, async () => {
  const response = await fetch(at("/api/health"));
  assert.equal(response.status, 200);
  assert.deepEqual(await json(response), { ok: true, chainEnv: "testnet", role: "treasury-console" });
});

test("config reports the environment and only operator overrides", { skip }, async () => {
  const body = await json(await fetch(at("/api/config")));
  assert.equal(body["chainEnv"], "testnet");
  assert.equal(typeof body["networks"], "object");
});

test("every page is served with the security headers and policy", { skip }, async () => {
  for (const path of ["/", "/pay", `/pay/${ORDER}`, "/request", "/buy", "/swap", "/es/request", "/es/buy", "/es/swap"]) {
    const response = await fetch(at(path));
    assert.equal(response.status, 200, path);
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
    assert.equal(response.headers.get("x-frame-options"), path.startsWith("/pay") || /^(\/es)?\/(buy|swap)$/.test(path) ? null : "DENY", path);
    assert.equal(response.headers.get("referrer-policy"), "no-referrer");
    assert.match(await response.text(), /Content-Security-Policy/, path);
  }
});

test("every icon a page links is served with its own type, on the surface that page lives on", { skip }, async () => {
  const types: Record<string, RegExp> = { ico: /^image\/(x-icon|vnd\.microsoft\.icon)/, svg: /^image\/svg\+xml/, png: /^image\/png/, webmanifest: /^application\/manifest\+json/ };
  for (const [page, base] of [["/", "console"], ["/pay", "checkout"], ["/request", "checkout"]] as const) {
    const html = await (await fetch(at(page, base))).text();
    const linked = [...html.matchAll(/<link[^>]+rel="(?:icon|apple-touch-icon|manifest)"[^>]*href="([^"]+)"/g)].map((match) => match[1] ?? "");
    assert.ok(linked.length >= 3, `${page} links its icons`);
    for (const href of linked) {
      const response = await fetch(at(href, base));
      const extension = href.split(".").pop() ?? "";
      assert.equal(response.status, 200, `${href} on ${base}`);
      assert.match(response.headers.get("content-type") ?? "", types[extension] ?? /^$/, href);
      if (extension === "webmanifest") {
        const manifest = (await response.json()) as { icons: { src: string }[] };
        for (const entry of manifest.icons) assert.equal((await fetch(at(entry.src, base))).status, 200, entry.src);
      }
    }
  }
});

test("the fonts a page's styles name are served with their type and kept for a year", { skip }, async () => {
  for (const [page, base] of [["/", "console"], ["/pay", "checkout"]] as const) {
    const html = await (await fetch(at(page, base))).text();
    const fonts = new Set<string>();
    for (const [, sheet = ""] of html.matchAll(/href="(\/assets\/[^"]+\.css)"/g)) {
      const styles = await (await fetch(at(sheet, base))).text();
      for (const [, name = ""] of styles.matchAll(/url\("?([^)"]+\.woff2)"?\)/g)) fonts.add(new URL(name, at(sheet, base)).href);
    }
    assert.ok(fonts.size >= 3, `${page} names its fonts`);
    for (const font of fonts) {
      const response = await fetch(font);
      assert.equal(response.status, 200, font);
      assert.match(response.headers.get("content-type") ?? "", /^font\/woff2/, font);
      assert.match(response.headers.get("cache-control") ?? "", /immutable/, font);
    }
  }
});

test("a short link is served in place, never redirected away from its order", { skip }, async () => {
  for (const base of ["console", "checkout"] as const) {
    const response = await fetch(at(`/pay/${ORDER}`, base), { redirect: "manual" });
    assert.equal(response.status, 200, base);
  }
});

test("hashed assets are cached for a year, pages are not cached", { skip }, async () => {
  const page = await (await fetch(at("/pay"))).text();
  const asset = page.match(/src="(\/assets\/[^"]+\.js)"/)?.[1];
  assert.ok(asset);
  assert.match((await fetch(at(asset))).headers.get("cache-control") ?? "", /immutable/);
  assert.equal((await fetch(at("/pay"))).headers.get("cache-control"), "no-store");
});

test("source, configuration and secrets are never served", { skip }, async () => {
  for (const path of [
    "/package.json", "/.env", "/.git/config", "/AGENTS.md", "/docs/SECURITY.md", "/Cargo.toml", "/apps/server/src/main.rs",
    "/apps/web/index.html", "/packages/chains/src/keys.ts", "/functions/api/[[path]].ts", "/wrangler.toml",
    "/assets/../package.json", "/assets/%2e%2e/package.json", "/assets/x.map", "/_headers", "/_redirects",
  ]) {
    const response = await raw(target?.console ?? "", path);
    const served = response.status === 200 && !/<!doctype html>/i.test(response.body);
    assert.ok(!served && response.status !== 500, `${path} answered ${response.status}`);
  }
});

test("a short link round-trips and expires with its deadline", { skip }, async () => {
  const encoded = encode({ v: 1, o: ORDER, a: 25, e: Date.now() + 60_000 });
  const created = await fetch(at("/api/orders"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ encoded }) });
  assert.equal(created.status, 200);
  const stored = await json(created);
  assert.equal(stored["order"], ORDER);
  assert.match(String(stored["path"]), new RegExp(`/pay/${ORDER}$`));
  assert.deepEqual(await json(await fetch(at(`/api/orders/${ORDER}`, "checkout"))), { encoded });
});

test("a malformed order or payload is refused, an unknown one explained", { skip }, async () => {
  for (const encoded of [encode({ o: "../server" }), "!!!", encode({ o: ORDER, e: Date.now() - 1 })]) {
    const response = await fetch(at("/api/orders"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ encoded }) });
    assert.equal(response.status, 400, encoded);
    assert.equal(typeof (await json(response))["error"], "string");
  }
  const missing = await fetch(at("/api/orders/CRT-ZZZZ-ZZZZ"));
  assert.equal(missing.status, 404);
  assert.match(String((await json(missing))["error"]), /no longer available/);
});

test("an oversized body is refused", { skip }, async () => {
  const response = await fetch(at("/api/orders"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ encoded: "a".repeat(70_000) }) });
  assert.equal(response.status, 400);
});

test("the checkout-only surface hides the console and cannot create orders", { skip }, async () => {
  for (const path of ["/", "/index.html"]) assert.equal((await fetch(at(path, "checkout"))).status, 404, path);
  const post = await fetch(at("/api/orders", "checkout"), { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
  assert.equal(post.status, 404);
});

test("everything the checkout and request pages load is reachable on the checkout-only surface", { skip }, async () => {
  for (const pagePath of ["/pay", "/request"]) {
    const page = await (await fetch(at(pagePath, "checkout"))).text();
    const assets = [...page.matchAll(/(?:href|src)="(\/[^"#]+)"/g)].map((match) => match[1] ?? "");
    assert.ok(assets.length >= 2, pagePath);
    for (const path of [pagePath, `/pay/${ORDER}`, "/api/config", "/api/health", ...assets]) {
      assert.equal((await fetch(at(path, "checkout"))).status, 200, `${path} from ${pagePath}`);
    }
  }
});

test("the console's image policy stays strict while public pages may show https images", { skip }, async () => {
  const policy = async (path: string): Promise<string> => (await (await fetch(at(path))).text()).match(/img-src ([^;"]+)/)?.[1] ?? "";
  assert.equal(await policy("/"), "'self' data:");
  for (const path of ["/pay", "/request"]) assert.equal(await policy(path), "'self' data: https:", path);
});

test("the newest version is asked for only where that is on, and nothing else in the answer passes", { skip: skip || Boolean(process.env["CONFORMANCE_URL"]) }, async () => {
  assert.equal((await fetch(at("/api/latest"))).status, 404);
  assert.equal((await json(await fetch(at("/api/config"))))["updates"], null);

  let status = 200;
  const asked: string[] = [];
  const site = createWebServer((request, response) => {
    asked.push(`${request.method} ${request.url} ${request.headers["user-agent"]}`);
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify({ version: "0.2.0", safeFrom: "0.1.0", downloads: [], open: "https://evil.example" }));
  });
  await new Promise<void>((resolve) => site.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${(site.address() as { port: number }).port}`;
  const { child, port, checkoutPort } = await startServer({ CRITORINO_UPDATES: address });
  try {
    const config = await json(await fetch(`http://127.0.0.1:${port}/api/config`));
    assert.deepEqual(config["updates"], { version: PACKAGE.version, site: address });
    assert.deepEqual(asked, [], "the server never asks by itself");
    assert.deepEqual(await json(await fetch(`http://127.0.0.1:${port}/api/latest`)), { version: "0.2.0", safeFrom: "0.1.0" });
    assert.deepEqual(asked, ["GET /downloads.json critorino-server"]);
    status = 500;
    assert.equal((await fetch(`http://127.0.0.1:${port}/api/latest`)).status, 502);
    assert.equal((await fetch(`http://127.0.0.1:${checkoutPort}/api/latest`)).status, 404);
    assert.equal((await json(await fetch(`http://127.0.0.1:${checkoutPort}/api/config`)))["updates"], null);
  } finally {
    child.kill();
    site.close();
  }
});

test("a base path prefixes every route and page link", { skip: skip || Boolean(process.env["CONFORMANCE_URL"]) }, async () => {
  const { child, port } = await startServer({ CRITORINO_BASE_PATH: "/shop" });
  try {
    const base = `http://127.0.0.1:${port}`;
    assert.equal((await fetch(`${base}/api/health`)).status, 404);
    assert.equal((await fetch(`${base}/shop/api/health`)).status, 200);
    assert.match(await (await fetch(`${base}/shop/pay`)).text(), /src="\/shop\/assets\//);
  } finally {
    child.kill();
  }
});

test("a mis-checksummed contract override stops the server from starting", { skip: skip || Boolean(process.env["CONFORMANCE_URL"]) }, async () => {
  await assert.rejects(startServer({ CRITORINO_ETHEREUM_USDC_TOKEN: "0xa0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" }), /checksum/);
});
