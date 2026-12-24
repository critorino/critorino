import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { createServer } from "node:net";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";

import { searchSite, type SearchIndex } from "../../packages/core/src/site-search.ts";

/* What the public site answers to search engines and AI agents. It runs against the Rust server, or against any other
   host of the same build with CONFORMANCE_SITE_URL. */

const ROOT = fileURLToPath(new URL("../../", import.meta.url));
const DIST = `${ROOT}apps/web/dist-site/`;
const BINARY = ["release", "debug"].map((profile) => `${ROOT}target/${profile}/critorino-server${process.platform === "win32" ? ".exe" : ""}`).find((path) => existsSync(path));
const given = process.env["CONFORMANCE_SITE_URL"]?.replace(/\/$/, "");
const skip = !existsSync(`${DIST}agents.json`) || (!given && !BINARY) ? "build first: npm run build:site and cargo build -p critorino-server" : false;

const built = <T>(name: string): T => JSON.parse(readFileSync(`${DIST}${name}`, "utf8")) as T;
let site = given ?? "";
let stop = (): void => {};

before(async () => {
  if (skip || given) return;
  const port = await new Promise<number>((resolve) => {
    const probe = createServer().listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() => resolve(typeof address === "object" && address ? address.port : 0));
    });
  });
  const child = spawn(BINARY ?? "", ["--no-browser"], { cwd: ROOT, stdio: "ignore", env: { ...process.env, PORT: String(port), CRITORINO_CONSOLE: "off", CRITORINO_SITE: "on", CRITORINO_WEB_DIST: DIST } });
  stop = () => child.kill();
  site = `http://127.0.0.1:${port}`;
  for (let tries = 0; tries < 60; tries += 1) {
    if (await fetch(`${site}/api/health`).then((answer) => answer.ok, () => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error("the server did not start");
});
after(() => stop());

const get = (path: string, accept = "text/html,application/xhtml+xml,*/*;q=0.8"): Promise<Response> => fetch(`${site}${path}`, { headers: { accept } });
const kind = (response: Response): string => response.headers.get("content-type")?.split(";")[0] ?? "";

test("robots.txt names the assistants' robots and says what they may do", { skip }, async () => {
  const text = await (await get("/robots.txt")).text();
  for (const name of ["OAI-SearchBot", "Claude-SearchBot", "PerplexityBot", "GPTBot", "ClaudeBot", "Google-Extended"]) assert.match(text, new RegExp(`^User-agent: ${name}$`, "m"));
  assert.match(text, /^Content-Signal: search=yes, ai-input=yes, ai-train=yes$/m);
  assert.doesNotMatch(text, /Disallow/);
  assert.match(text, /^Sitemap: https?:\/\/\S+\/sitemap\.xml$/m);
});

test("every page an assistant asks for in Markdown comes in Markdown, and people still get the page", { skip }, async () => {
  const { markdown } = built<{ markdown: Record<string, string> }>("agents.json");
  assert.ok(Object.keys(markdown).length > 20);
  for (const [path, file] of Object.entries(markdown)) {
    const answer = await get(path, "text/markdown, text/html;q=0.9");
    assert.equal(answer.status, 200, path);
    assert.equal(kind(answer), "text/markdown", path);
    assert.match(answer.headers.get("vary") ?? "", /accept/i, path);
    assert.equal(await answer.text(), readFileSync(`${DIST}${file}`, "utf8"), path);
    const page = await get(path);
    assert.equal(kind(page), "text/html", path);
    assert.match(page.headers.get("vary") ?? "", /accept/i, path);
    assert.match(await page.text(), /<h1/, path);
  }
});

test("the home page says where everything for machines is, and each address works", { skip }, async () => {
  const link = (await get("/")).headers.get("link") ?? "";
  const places = Array.from(link.matchAll(/<([^>]+)>; rel="([\w-]+)"/g), (match) => [match[2], match[1]] as const);
  assert.ok(places.some(([rel]) => rel === "ai-catalog") && places.some(([rel]) => rel === "describedby") && places.some(([rel]) => rel === "service-doc"), link);
  for (const [, path] of places) assert.equal((await get(path ?? "", "*/*")).status, 200, path);
});

test("catalogs have the types and fields their readers check", { skip }, async () => {
  const catalog = await get("/.well-known/ai-catalog.json", "*/*");
  assert.equal(kind(catalog), "application/ai-catalog+json");
  assert.equal(catalog.headers.get("access-control-allow-origin"), "*");
  const { entries } = await catalog.json() as { entries: Record<string, unknown>[] };
  for (const entry of entries) assert.ok(/^urn:air:[a-z0-9.-]+(:[a-z0-9-]+){1,2}$/.test(String(entry["identifier"])) && entry["type"] && entry["url"] && !("data" in entry), JSON.stringify(entry));

  const { $schema, skills } = await (await get("/.well-known/agent-skills/index.json", "*/*")).json() as { $schema: string; skills: { name: string; description: string; url: string; digest: string }[] };
  assert.equal($schema, "https://schemas.agentskills.io/discovery/0.2.0/schema.json");
  for (const skill of skills) {
    const text = await (await get(new URL(skill.url).pathname, "*/*")).text();
    assert.equal(skill.digest, `sha256:${createHash("sha256").update(text).digest("hex")}`);
    assert.match(text, new RegExp(`^---\nname: ${skill.name}\ndescription: `));
  }

  if (existsSync(`${DIST}.well-known/api-catalog`)) {
    const answer = await get("/.well-known/api-catalog", "*/*");
    assert.equal(kind(answer), "application/linkset+json");
    const { linkset } = await answer.json() as { linkset: Record<string, unknown>[] };
    assert.ok(linkset[0]?.["anchor"] && linkset[0]["service-desc"] && linkset[0]["service-doc"]);
  }
});

test("the site can be searched, with the same answer on every host", { skip }, async () => {
  const index = built<SearchIndex>("search.json");
  for (const query of ["fees", "card payments identity check", "¿Cuánto cobran por una tarjeta?", "WooCommerce", "verify a webhook signature", "lemon squeezy", "zzzz", "constructor", "a".repeat(400), "50% & more?"]) {
    const answer = await get(`/.well-known/search?q=${encodeURIComponent(query)}`, "*/*");
    assert.equal(answer.status, 200, query);
    assert.equal(kind(answer), "text/markdown");
    assert.equal(await answer.text(), searchSite(index, query), query);
  }
  assert.equal((await get("/.well-known/search", "*/*")).status, 400);
});

test("a search finds the page that answers it", { skip }, () => {
  const index = built<SearchIndex>("search.json");
  const first = (query: string): string => /^## (\S+)/m.exec(searchSite(index, query))?.[1] ?? "";
  for (const [query, page] of [
    ["what does a card payment cost", "/guides/"], ["lemon squeezy closing alternative", "/guides/lemon-squeezy-alternative"], ["add to WooCommerce store", "/integrations"],
    ["coinbase commerce replacement", "/guides/coinbase-commerce-alternative"], ["cobrar sin stripe", "/es/guides/get-paid-without-stripe"], ["host it on my own server", "/open-source"],
  ] as const) assert.ok(new URL(first(query)).pathname.startsWith(page), `${query}: ${first(query)}`);
});

test("no address in the search results or the sitemap is broken", { skip }, async () => {
  const urls = new Set([...built<SearchIndex>("search.json").entries.flatMap((entry) => [entry.url, entry.full]), ...Array.from(readFileSync(`${DIST}sitemap.xml`, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1] ?? "")]);
  const pages = new Map<string, string>();
  for (const url of urls) {
    const { pathname, hash } = new URL(url);
    if (!pages.has(pathname)) {
      const answer = await get(pathname);
      assert.equal(answer.status, 200, pathname);
      pages.set(pathname, await answer.text());
    }
    if (hash) assert.ok(pages.get(pathname)?.includes(`id="${hash.slice(1)}"`), url);
  }
});

test("any page may read the list of versions, because the phone app asks for it from a page of its own", { skip }, async () => {
  const answer = await fetch(`${site}/downloads.json`);
  // Without a published release there is no list, and nothing to read.
  if (answer.status === 404) return;
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get("access-control-allow-origin"), "*");
  assert.match(((await answer.json()) as { version: string }).version, /^\d+\.\d+\.\d+$/);
});

test("asking for headers only gets the page's own answer, without its body", { skip }, async () => {
  for (const path of ["/", "/docs", "/es/docs", "/llms.txt", "/sitemap.xml"]) {
    const answer = await fetch(`${site}${path}`, { method: "HEAD" });
    assert.equal(answer.status, 200, path);
    assert.equal(kind(answer), kind(await get(path)), path);
    assert.equal((await answer.arrayBuffer()).byteLength, 0, path);
  }
});

test("an address that does not exist answers 404 with a page of its own, never with the home page", { skip }, async () => {
  for (const [path, words] of [["/no-such-page", /There is no page here/], ["/docs/nothing-here", /There is no page here/], ["/es/no-existe", /Aquí no hay ninguna página/]] as const) {
    const answer = await get(path);
    assert.equal(answer.status, 404, path);
    assert.match(await answer.text(), words, path);
  }
});

test("the public site counts visits, and never on a page that opens somebody's order or in other people's copies", { skip }, () => {
  const counts = (file: string): boolean => /critorino-visits/.test(readFileSync(file, "utf8"));
  for (const page of ["index", "buy", "guides/accept-usdt", "es/swap"]) assert.ok(counts(`${DIST}${page}.html`), page);
  for (const page of ["pay", "item", "404"]) assert.ok(!counts(`${DIST}${page}.html`), page);
  for (const copy of ["dist", "dist-app"]) for (const page of ["index", "buy", "request"]) if (existsSync(`${ROOT}apps/web/${copy}/${page}.html`)) assert.ok(!counts(`${ROOT}apps/web/${copy}/${page}.html`), `${copy} ${page}`);
});

test("every page fits in a search result and says what it is", { skip }, () => {
  const text = (html: string, pattern: RegExp): string => (pattern.exec(html)?.[1] ?? "").replace(/&\w+;/g, "&");
  for (const [, url] of readFileSync(`${DIST}sitemap.xml`, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g)) {
    const path = new URL(url!).pathname;
    const html = readFileSync(`${DIST}${path.endsWith("/") ? `${path.slice(1)}index` : path.slice(1)}.html`, "utf8");
    const title = text(html, /<title>(.*?)<\/title>/);
    const description = text(html, /<meta name="description" content="([^"]*)"/);
    assert.ok(title.length >= 15 && title.length <= 65, `${path}: a title of ${title.length} letters`);
    assert.ok(description.length >= 70 && description.length <= 165, `${path}: a description of ${description.length} letters`);
    const graph = Array.from(html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g), (match) => (JSON.parse(match[1]!) as { "@graph": { "@type": string; itemListElement?: { item: string }[] }[] })["@graph"]).flat();
    const kinds = graph.map((node) => node["@type"]);
    assert.ok(kinds.includes("Organization") && (kinds.includes("BreadcrumbList") || /^\/(?:\w\w\/)?$/.test(path)), `${path}: ${kinds.join(", ")}`);
    assert.equal(kinds.includes("WebSite"), path === "/", path);
    const last = graph.find((node) => node["@type"] === "BreadcrumbList")?.itemListElement?.at(-1)?.item;
    if (last) assert.equal(last, url);
  }
});
