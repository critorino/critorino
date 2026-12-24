import assert from "node:assert/strict";
import { test } from "node:test";

import { normaliseIssued, openConflicts, pruneIssued, UNDATED_WINDOW_MS, type IssuedLink } from "../src/reuse.ts";

const NOW = 1_800_000_000_000;
const EVM = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const link = (over: Partial<IssuedLink> = {}): IssuedLink => ({
  order: "CRT-AAAA-BBBB",
  addresses: { BASE: EVM, SOLANA: "7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV" },
  expiresAt: NOW + 60_000,
  createdAt: NOW - 60_000,
  ...over,
});

test("an address on an open link conflicts, whatever its letter case", () => {
  const found = openConflicts([link()], { BASE: EVM.toLowerCase() }, NOW);
  assert.equal(found.length, 1);
  assert.equal(found[0]?.network, "BASE");
});

test("the same address on another network is not a conflict", () => {
  assert.deepEqual(openConflicts([link()], { POLYGON: EVM }, NOW), []);
});

test("Solana is exempt: each link has its own reference", () => {
  assert.deepEqual(openConflicts([link()], { SOLANA: "7EcDhSYGxXyscszYEp35KHN8vvw3svAuLKTzXwCFLtV" }, NOW), []);
});

test("expired links and the link being updated do not conflict", () => {
  assert.deepEqual(openConflicts([link({ expiresAt: NOW - 1 })], { BASE: EVM }, NOW), []);
  assert.deepEqual(openConflicts([link()], { BASE: EVM }, NOW, "CRT-AAAA-BBBB"), []);
});

test("a link with no deadline counts as open for a week, then is pruned", () => {
  const undated = link({ expiresAt: null, createdAt: NOW - UNDATED_WINDOW_MS + 1000 });
  assert.equal(openConflicts([undated], { BASE: EVM }, NOW).length, 1);
  assert.deepEqual(pruneIssued([undated], NOW + 2000), []);
});

test("stored records that are malformed are dropped", () => {
  assert.deepEqual(normaliseIssued("x"), []);
  assert.equal(normaliseIssued([link(), { order: 1 }, null]).length, 1);
});
