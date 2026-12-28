import assert from "node:assert/strict";
import { test } from "node:test";

type Assets = (url: string) => Promise<Response>;

// The functions are checked with the host's own types, which clash with the browser's, so this file only knows the shape.
const functions: string = "../functions/_middleware.ts";
const { onRequest } = (await import(functions)) as { onRequest: (context: unknown) => Promise<Response> };

function visit(path: string, assets: Assets, accept = "text/html"): Promise<Response> {
  const request = new Request(`https://shop.example${path}`, { headers: { accept } });
  return onRequest({ request, env: { ASSETS: { fetch: assets } }, next: async () => new Response("<h1>Page</h1>", { headers: { "content-type": "text/html" } }) });
}

const files: Assets = async (url) => (url.endsWith("/agents.json") ? Response.json({ markdown: { "/": "index.md" } }) : new Response("# Page"));

test("a visitor who leaves while the first page loads holds nobody up", async () => {
  void visit("/", () => new Promise(() => undefined));
  const next = await visit("/", files);
  assert.equal(await next.text(), "<h1>Page</h1>");
  assert.equal(next.headers.get("vary"), "Accept");
});

test("an agent that asks for Markdown gets it", async () => {
  const answer = await visit("/", files, "text/markdown");
  assert.equal(answer.headers.get("content-type"), "text/markdown; charset=utf-8");
  assert.equal(await answer.text(), "# Page");
});
