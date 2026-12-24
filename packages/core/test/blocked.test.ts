import assert from "node:assert/strict";
import { test } from "node:test";

import { addressMark, isBlocked } from "../src/blocked.ts";

const SHOP = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const BITCOIN = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";

test("a reported address is recognised however it is written, and the list does not show it", async () => {
  const marks = [await addressMark(SHOP)];
  assert.match(marks[0]!, /^[0-9a-f]{64}$/);
  assert.equal(await isBlocked([BITCOIN, SHOP.toLowerCase()], marks), true);
  assert.equal(await isBlocked([BITCOIN], marks), false);
});

test("a list that is empty or damaged blocks nobody", async () => {
  for (const marks of [[], null, undefined, {}, "x", [1]]) assert.equal(await isBlocked([SHOP], marks), false);
});
