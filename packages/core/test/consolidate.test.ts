import assert from "node:assert/strict";
import { test } from "node:test";

import { InsufficientBalanceError, selectForConsolidation } from "../src/consolidate.ts";

const WALLETS = [
  { index: 1, raw: 40n },
  { index: 2, raw: 5n },
  { index: 3, raw: 0n },
  { index: 4, raw: 15n },
];

test("smallest balances are emptied first, and only the shortfall is taken from the last", () => {
  const { selected, total } = selectForConsolidation(WALLETS, 30n);
  assert.deepEqual(selected.map((entry) => [entry.index, entry.sendAtomic]), [[2, 5n], [4, 15n], [1, 10n]]);
  assert.equal(total, 30n);
});

test("asking for less than one balance moves only that amount", () => {
  assert.deepEqual(selectForConsolidation(WALLETS, 3n).selected.map((entry) => entry.sendAtomic), [3n]);
});

test("amounts beyond a double's precision stay exact", () => {
  const huge = [{ raw: 10n ** 30n + 1n }, { raw: 7n }];
  const { selected } = selectForConsolidation(huge, 10n ** 30n);
  assert.equal(selected.reduce((sum, entry) => sum + entry.sendAtomic, 0n), 10n ** 30n);
});

test("a shortfall reports required and available in base units", () => {
  assert.throws(() => selectForConsolidation(WALLETS, 61n), (error: unknown) =>
    error instanceof InsufficientBalanceError && error.requiredAtomic === 61n && error.availableAtomic === 60n);
});

test("zero or negative targets are refused", () => {
  assert.throws(() => selectForConsolidation(WALLETS, 0n), RangeError);
});
