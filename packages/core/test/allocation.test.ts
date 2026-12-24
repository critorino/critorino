import assert from "node:assert/strict";
import { test } from "node:test";

import { AllocationError, nextIndex } from "../src/allocation.ts";

const base = { strategy: "fresh" as const, firstIndex: 2, poolSize: 3, usedIndices: [] as number[], openIndices: new Set<number>(), fundedIndices: new Set<number>() };

test("fresh starts at the first payment index, past the reserved ones", () => {
  assert.equal(nextIndex(base), 2);
});

test("fresh never goes back to an index a request already used", () => {
  assert.equal(nextIndex({ ...base, usedIndices: [2, 7, 3] }), 8);
});

test("fresh skips addresses that have received funds", () => {
  assert.equal(nextIndex({ ...base, usedIndices: [2], fundedIndices: new Set([3, 4]) }), 5);
});

test("fresh works before any scan", () => {
  assert.equal(nextIndex({ ...base, fundedIndices: null }), 2);
});

test("pool reuses the lowest address that is empty and has no open request", () => {
  assert.equal(nextIndex({ ...base, strategy: "pool", usedIndices: [2, 3, 4], openIndices: new Set([2]), fundedIndices: new Set([3]) }), 4);
});

test("pool refuses when every address is busy", () => {
  assert.throws(() => nextIndex({ ...base, strategy: "pool", openIndices: new Set([2]), fundedIndices: new Set([3, 4]) }), AllocationError);
});

test("pool refuses without a scan, because it cannot tell which addresses hold funds", () => {
  assert.throws(() => nextIndex({ ...base, strategy: "pool", fundedIndices: null }), /balance scan/);
});
