import assert from "node:assert/strict";
import { test } from "node:test";

import { MAX_POOL_SIZE, mapWithLimit, poolSizeProblem } from "../src/scan.ts";

test("a workable pool size is accepted without comment", () => {
  for (const size of [1, 100, 501, 4000]) assert.equal(poolSizeProblem(size), null);
});

test("a pool past the cache ceiling is refused and points at gap-limit scanning", () => {
  for (const size of [4001, 1_000_000]) assert.match(poolSizeProblem(size) ?? "", /past what this browser can cache.*gap-limit/is);
});

test("nonsense sizes are rejected", () => {
  for (const size of [0, -5, Number.NaN, "abc", undefined, 2.5]) assert.ok(poolSizeProblem(size));
});

test("the ceiling leaves headroom under a 5 MB quota", () => {
  assert.ok(MAX_POOL_SIZE * 6 * 186 < 5 * 1024 * 1024);
});

test("concurrency never exceeds the limit and results keep their order", async () => {
  let inFlight = 0;
  let peak = 0;
  const results = await mapWithLimit([1, 2, 3, 4, 5, 6], 2, async (value) => {
    inFlight += 1;
    peak = Math.max(peak, inFlight);
    await new Promise((resolve) => setTimeout(resolve, 5));
    inFlight -= 1;
    return value * 10;
  });
  assert.deepEqual(results, [10, 20, 30, 40, 50, 60]);
  assert.equal(peak, 2);
});

test("an empty list resolves immediately", async () => {
  assert.deepEqual(await mapWithLimit([], 4, async () => 1), []);
});
