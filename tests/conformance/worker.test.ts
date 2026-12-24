import assert from "node:assert/strict";
import { test } from "node:test";

/* The one-click Cloudflare Worker. Run `npx wrangler dev --port 8797` in the repository, then
   CONFORMANCE_WORKER_URL=http://127.0.0.1:8797 node --test tests/conformance/worker.test.ts */

const base = process.env["CONFORMANCE_WORKER_URL"]?.replace(/\/+$/, "");
const skip = base ? false : "set CONFORMANCE_WORKER_URL";
const get = (path: string, init: RequestInit = {}): Promise<Response> => fetch(`${base}${path}`, { redirect: "manual", ...init });

test("the pages for customers open with their security headers", { skip }, async () => {
  for (const path of ["/pay", "/pay/CRT-4KTQ-9WHM", "/request", "/buy", "/swap", "/es/request", "/es/buy", "/es/swap"]) {
    const answer = await get(path);
    assert.equal(answer.status, 200, path);
    assert.match(answer.headers.get("content-type") ?? "", /text\/html/, path);
    assert.equal(answer.headers.get("x-content-type-options"), "nosniff", path);
    assert.match(await answer.text(), /Content-Security-Policy/, path);
    assert.equal(answer.headers.get("x-frame-options"), /pay|buy|swap/.test(path) ? null : "DENY", path);
  }
});

test("the first page makes payment links, and the console is not there", { skip }, async () => {
  const first = await get("/");
  assert.equal(first.status, 302);
  assert.equal(new URL(first.headers.get("location") ?? "").pathname, "/request");
  assert.equal((await get("/index.html")).status, 404);
  const config = (await (await get("/api/config")).json()) as Record<string, unknown>;
  assert.equal(config["console"], false);
  assert.equal(config["chainEnv"], "mainnet");
});

test("it stores no orders and shows nothing of how it was built", { skip }, async () => {
  assert.equal((await get("/api/orders", { method: "POST", body: "{}" })).status, 404);
  for (const path of ["/_routes.json", "/_headers", "/wrangler.jsonc", "/nothing-here"]) assert.equal((await get(path)).status, 404, path);
});
