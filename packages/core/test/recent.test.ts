import assert from "node:assert/strict";
import { test } from "node:test";

import { networksFor } from "../src/networks.ts";
import { createPayload } from "../src/paylink.ts";
import { normaliseRecent, putRecent, railKey, readRequest, requestRails, worthChecking, type RecentEntry } from "../src/recent.ts";

const NETWORKS = networksFor("mainnet");
const EVM = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const NOW = 1_800_000_000_000;
const HOUR = 3_600_000;

const request = (options: object = {}): RecentEntry => {
  const payload = createPayload({ amountUsd: "45.00", label: "Ana", addresses: { BASE: EVM, BITCOIN: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq" }, index: 0, chainEnv: "mainnet", expiresAt: null, ...options });
  return { kind: "request", id: payload.o, title: "Mugs", amount: "$45.00", env: "mainnet", createdAt: NOW, expiresAt: NOW + HOUR, status: "open", url: "https://x.test/pay#a", rails: requestRails(payload, NETWORKS) };
};
const started = (entry: RecentEntry, held = 0n): RecentEntry => readRequest(entry, new Map(entry.rails!.map((rail) => [railKey(rail), held])), NOW);
const usdc = (entry: RecentEntry): string => railKey(entry.rails!.find((rail) => rail.asset === "USDC")!);
const btc = (entry: RecentEntry): string => railKey(entry.rails!.find((rail) => rail.asset === "BTC")!);

test("a dollar price has an amount to expect only in dollar coins", () => {
  const rails = request().rails!;
  assert.equal(rails.find((rail) => rail.asset === "USDC")!.due, "44550000");
  assert.equal(rails.find((rail) => rail.asset === "BTC")!.due, null);
});

test("a price in a coin expects exactly that", () => {
  assert.deepEqual([...new Set(request({ amountUsd: null, amountCoin: "0.015", coin: "BTC" }).rails!.map((rail) => rail.due))], ["1500000"]);
});

test("money that was there before does not count as payment", () => {
  const entry = started(request(), 900_000_000n);
  assert.equal(entry.status, "open");
  assert.equal(readRequest(entry, new Map([[usdc(entry), 900_000_000n]]), NOW + 1).status, "open");
  const paid = readRequest(entry, new Map([[usdc(entry), 945_000_000n]]), NOW + 2);
  assert.equal(paid.status, "paid");
  assert.equal(paid.arrived, `${usdc(entry)}:45000000`);
});

test("part of the amount, and coins whose price moves, are named for what they are", () => {
  const entry = started(request());
  assert.equal(readRequest(entry, new Map([[usdc(entry), 20_000_000n]]), NOW).status, "partial");
  assert.equal(readRequest(entry, new Map([[btc(entry), 45_000n]]), NOW).status, "arrived");
});

test("a network that does not answer changes nothing", () => {
  const entry = started(request());
  const partial = readRequest(entry, new Map([[usdc(entry), 20_000_000n]]), NOW);
  assert.equal(readRequest(partial, new Map(), NOW + 1).status, "partial");
  assert.equal(readRequest(entry, new Map(), NOW + 1).status, "open");
});

test("after the deadline it is expired, and a late payment is still noticed for a day", () => {
  const entry = readRequest(started(request()), new Map(), NOW + 2 * HOUR);
  assert.equal(entry.status, "expired");
  assert.ok(worthChecking(entry, NOW + 20 * HOUR));
  assert.ok(!worthChecking(entry, NOW + 26 * HOUR));
  assert.equal(readRequest(entry, new Map([[usdc(entry), 45_000_000n]]), NOW + 3 * HOUR).status, "paid");
});

test("Solana counts from zero, because each link has its own reference", () => {
  const payload = createPayload({ amountUsd: "10.00", label: "Ana", addresses: { SOLANA: "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin" }, index: 0, chainEnv: "mainnet", expiresAt: null });
  const rails = requestRails(payload, NETWORKS);
  assert.ok(rails.length >= 2);
  for (const rail of rails) assert.deepEqual([rail.baseline, rail.reference], ["0", payload.f]);
});

test("the list replaces an updated request, keeps the newest first and drops old finished ones", () => {
  const first = { ...request(), id: "A-1" };
  const list = putRecent([first, { ...request(), id: "OLD", status: "paid", createdAt: NOW - 40 * 24 * HOUR }], { ...request(), id: "A-2" }, NOW, "A-1");
  assert.deepEqual(list.map((entry) => entry.id), ["A-2"]);
  const many = Array.from({ length: 80 }, (_, index) => ({ ...request(), id: `N-${index}` })).reduce<RecentEntry[]>((all, entry) => putRecent(all, entry, NOW), []);
  assert.equal(many.length, 50);
  assert.equal(many[0]!.id, "N-79");
});

test("damaged storage is ignored", () => {
  assert.deepEqual(normaliseRecent(null), []);
  assert.deepEqual(normaliseRecent([null, 3, {}, { ...request(), kind: "x" }, { ...request(), expiresAt: "soon" }]), []);
  assert.equal(normaliseRecent([request()]).length, 1);
});
