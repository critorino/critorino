import assert from "node:assert/strict";
import { test } from "node:test";

import {
  collapseInternal,
  type HistoryRow,
} from "../src/history-types.ts";

const row = (over: Partial<HistoryRow>): HistoryRow => ({
  networkId: "ETHEREUM", txid: "0xaa", asset: "USDC", atomic: "10000000", decimals: 6, direction: "in",
  address: "0xours1", counterparty: "0xours2", confirmed: true, timestamp: 1000, ...over,
});

test("both sides of an internal move collapse into one row", () => {
  const collapsed = collapseInternal([
    row({ direction: "out", address: "0xours1", counterparty: "0xours2" }),
    row({ direction: "in", address: "0xours2", counterparty: "0xours1" }),
  ]);
  assert.equal(collapsed.length, 1);
  assert.equal(collapsed[0]?.direction, "internal");
  assert.equal(collapsed[0]?.address, "0xours1");
  assert.equal(collapsed[0]?.counterparty, "0xours2");
});

test("a genuine deposit is never collapsed away", () => {
  assert.deepEqual(collapseInternal([row({ direction: "in" })]).map((entry) => entry.direction), ["in"]);
});

test("a withdrawal to an outside address stays outgoing", () => {
  assert.deepEqual(collapseInternal([row({ direction: "out", counterparty: "0xexchange" })]).map((entry) => entry.direction), ["out"]);
});

test("the amount kept is the one that landed, not the one that was debited", () => {
  const collapsed = collapseInternal([
    row({ direction: "out", atomic: "596810509000138800", decimals: 18, asset: "ETH" }),
    row({ direction: "in", atomic: "596700000000000000", decimals: 18, asset: "ETH", address: "0xours2" }),
  ]);
  assert.equal(collapsed.length, 1);
  assert.equal(collapsed[0]?.atomic, "596700000000000000");
});

test("one transaction touching several assets keeps them apart", () => {
  const collapsed = collapseInternal([
    row({ direction: "out", asset: "USDC" }),
    row({ direction: "in", asset: "USDC", address: "0xours2" }),
    row({ direction: "in", asset: "ETH", atomic: "1", decimals: 18 }),
  ]);
  assert.deepEqual(collapsed.map((entry) => entry.direction).sort(), ["in", "internal"]);
});

test("the same hash on two rails is not treated as one movement", () => {
  assert.equal(collapseInternal([
    row({ direction: "out", networkId: "ETHEREUM" }),
    row({ direction: "in", networkId: "BASE", address: "0xours2" }),
  ]).length, 2);
});

test("rows come back newest first, with unconfirmed rows on top", () => {
  const collapsed = collapseInternal([
    row({ txid: "0xold", timestamp: 100 }),
    row({ txid: "0xnew", timestamp: 900 }),
    row({ txid: "0xpending", timestamp: null, confirmed: false }),
  ]);
  assert.deepEqual(collapsed.map((entry) => entry.txid), ["0xpending", "0xnew", "0xold"]);
});
