import assert from "node:assert/strict";
import { test } from "node:test";

import { convertRoundingUp, formatAtomic, parseAmountToAtomic, plainAmount, toAtomic } from "../src/amounts.ts";

test("atomic conversion does not go through floating point", () => {
  assert.equal(toAtomic("0.1", 18), 100000000000000000n);
  assert.equal(toAtomic("1.005", 6), 1005000n);
  assert.equal(toAtomic("0.00000001", 8), 1n);
  assert.equal(toAtomic("49.99", 6), 49990000n);
});

test("more precision than the token allows is an error, not a silent truncation", () => {
  assert.throws(() => toAtomic("0.0000000001", 8), /more precision/);
});

test("numbers in exponent notation convert exactly", () => {
  assert.equal(toAtomic(1e-7, 8), 10n);
  assert.equal(toAtomic(1e21, 0), 1000000000000000000000n);
});

test("junk is an error, not zero", () => {
  assert.throws(() => toAtomic("abc", 6), /not a number/);
  assert.throws(() => toAtomic("", 6), /not a number/);
  assert.throws(() => toAtomic(Number.NaN, 6), /finite/);
});

test("operator input parses to atomic units", () => {
  assert.equal(parseAmountToAtomic("25", 6), 25000000n);
  assert.equal(parseAmountToAtomic("0.1", 18), 100000000000000000n);
  assert.equal(parseAmountToAtomic(".5", 2), 50n);
});

test("a comma is refused, because 1,5 means one and a half in Spanish", () => {
  assert.equal(parseAmountToAtomic("1,5", 6), null);
  assert.equal(parseAmountToAtomic("1,000", 6), null);
});

test("typed amounts are read as each country writes them, and one that can mean two things is left to be refused", () => {
  for (const [typed, read] of [
    ["25,50", "25.50"], ["0,125", "0.125"], ["1234,5", "1234.5"], [",5", ".5"], ["1.250,50", "1250.50"], ["1,250.50", "1250.50"], ["1.234.567,8", "1234567.8"],
    ["1,234,567", "1234567"], ["1.234.567", "1234567"], ["$ 25", "25"], ["1\u00a0250,5", "1250.5"], ["25.50", "25.50"], ["1.250", "1.250"], ["", ""],
  ] as const) assert.equal(plainAmount(typed), read, typed);
  for (const typed of ["1,250", "999,000", "1,25,30", "1,2.3,4", "12,34.5", "1.2,3.4"]) assert.equal(parseAmountToAtomic(plainAmount(typed), 6), null, typed);
});

test("zero, negatives, exponent notation and too many decimals are refused", () => {
  assert.equal(parseAmountToAtomic("0", 6), null);
  assert.equal(parseAmountToAtomic("-1", 6), null);
  assert.equal(parseAmountToAtomic("1.3987670752921759e+48", 6), null);
  assert.equal(parseAmountToAtomic("0x10", 6), null);
  assert.equal(parseAmountToAtomic("1.1234567", 6), null);
});

test("atomic units render back without drift or exponent notation", () => {
  assert.equal(formatAtomic(25000000n, 6), "25");
  assert.equal(formatAtomic(1n, 18), "0.000000000000000001");
  assert.equal(formatAtomic(-1500n, 3), "-1.5");
  for (const text of ["0.1", "123.456789", "1000000"]) {
    assert.equal(formatAtomic(parseAmountToAtomic(text, 18) ?? 0n, 18), text);
  }
});

test("conversion at a price rounds up and only up", () => {
  assert.equal(convertRoundingUp(10000n, 2, "3", 2), 3334n);
  assert.equal(convertRoundingUp(5000n, 2, "2", 2), 2500n);
  assert.throws(() => convertRoundingUp(100n, 2, "0", 2), /greater than zero/);
});
