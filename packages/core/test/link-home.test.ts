import assert from "node:assert/strict";
import { test } from "node:test";

import { isPublicOrigin, linkOrigin, type LinkHomeInput } from "../src/link-home.ts";

const base: LinkHomeInput = { choice: "auto", own: null, publicUrl: null, page: "http://localhost:3001", served: true, mainnet: true };

test("on your own computer, links open on the hosted checkout with nothing to set up", () => {
  assert.deepEqual(linkOrigin(base), { origin: "https://critorino.com", kind: "critorino", shortLinks: false });
  assert.equal(linkOrigin({ ...base, page: "https://192.168.1.20" }).kind, "critorino");
  assert.equal(linkOrigin({ ...base, page: "https://app.critorino.invalid" }).kind, "critorino");
});

test("a server with a public address or a tunnel uses it, with short links", () => {
  assert.deepEqual(linkOrigin({ ...base, publicUrl: "https://pay.shop.com/" }), { origin: "https://pay.shop.com", kind: "server", shortLinks: true });
  assert.deepEqual(linkOrigin({ ...base, page: "https://console.shop.com/critorino" }), { origin: "https://console.shop.com/critorino", kind: "page", shortLinks: true });
  assert.equal(linkOrigin({ ...base, page: "https://shop.pages.dev", served: false }).shortLinks, false);
});

test("your own address is used when you choose it, and only then", () => {
  assert.equal(linkOrigin({ ...base, choice: "own", own: "https://pay.shop.com", publicUrl: "https://x.trycloudflare.com" }).origin, "https://pay.shop.com");
  assert.equal(linkOrigin({ ...base, own: "https://pay.shop.com" }).kind, "critorino");
  assert.equal(linkOrigin({ ...base, choice: "critorino", own: "https://pay.shop.com", publicUrl: "https://pay.shop.com" }).kind, "critorino");
});

test("test links never point at the hosted checkout, which takes mainnet links only", () => {
  assert.deepEqual(linkOrigin({ ...base, mainnet: false }), { origin: "http://localhost:3001", kind: "local", shortLinks: true });
  assert.equal(linkOrigin({ ...base, mainnet: false, choice: "critorino" }).kind, "local");
});

test("only public https names count as reachable by a customer", () => {
  for (const url of ["https://pay.shop.com", "https://a.b.co"]) assert.equal(isPublicOrigin(url), true, url);
  for (const url of ["http://pay.shop.com", "https://localhost", "https://10.0.0.5", "https://shop.local", "https://nas", "file:///x", ""]) assert.equal(isPublicOrigin(url), false, url);
});
