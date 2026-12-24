import assert from "node:assert/strict";
import { test } from "node:test";

import { afterWrong, centsUp, leftToday, openKeys, parseSealedKeys, recipientCheck, sealKeys } from "../src/spending.ts";

test("a saved key opens with its password only, and its limit cannot be edited", async () => {
  const kept = await sealKeys("the keys", { families: ["EVM"], mainnet: true, limit: 50_000 }, "a good password");
  assert.equal(await openKeys(kept, "a good password"), "the keys");
  await assert.rejects(openKeys(kept, "a bad password!"), /password is wrong/);
  for (const change of [{ limit: 5_000_000 }, { mainnet: false }, { families: ["EVM", "TRON"] }]) await assert.rejects(openKeys({ ...kept, ...change }, "a good password"), /wrong/);
  assert.doesNotMatch(JSON.stringify(kept), /the keys/);
  await assert.rejects(sealKeys("x", { families: ["EVM"], mainnet: true, limit: 1 }, "short"), /at least 10/);
});

test("what is stored is read only when whole, and never with a cheaper password check", async () => {
  const kept = await sealKeys("k", { families: ["TRON"], mainnet: true, limit: 100 }, "a good password");
  assert.deepEqual(parseSealedKeys(JSON.stringify(kept)), kept);
  for (const bad of [null, "", "{", JSON.stringify({ ...kept, limit: 0 }), JSON.stringify({ ...kept, cost: { m: 8, t: 1, p: 1 } })]) assert.equal(parseSealedKeys(bad), null);
});

test("wrong passwords wait longer each time", () => {
  let tries = { failed: 0, waitUntil: 0 };
  const waits = Array.from({ length: 12 }, () => (tries = afterWrong(tries, 0)).waitUntil / 1000);
  assert.deepEqual(waits, [0, 0, 5, 10, 20, 40, 80, 160, 300, 300, 300, 300]);
});

test("the day's limit starts again the next day, and amounts round up", () => {
  assert.equal(leftToday(50_000, null, "2026-12-22"), 50_000);
  assert.equal(leftToday(50_000, { day: "2026-12-22", cents: 20_000 }, "2026-12-22"), 30_000);
  assert.equal(leftToday(50_000, { day: "2026-12-21", cents: 50_000 }, "2026-12-22"), 50_000);
  assert.equal(leftToday(100, { day: "2026-12-22", cents: 900 }, "2026-12-22"), 0);
  assert.deepEqual([centsUp(45), centsUp(0.001), centsUp(1.1), centsUp(0.07 * 3)], [4_500, 1, 110, 21]);
});

test("an address that only looks like a known one is told apart", () => {
  const known = ["0x927FcC1d1860E22448E7031cd74D47695178eADA", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"];
  assert.deepEqual(recipientCheck(known, "0x927fcc1d1860e22448e7031cd74d47695178eada"), { state: "known" });
  assert.deepEqual(recipientCheck(known, "0x927F000000000000000000000000000000000ADA".replace("0ADA", "eADA")), { state: "alike", other: known[0] });
  assert.deepEqual(recipientCheck(known, "TR7NH1111111111111111111111111Lj6t"), { state: "alike", other: known[1] });
  assert.deepEqual(recipientCheck(known, "0x505e71695E9bc45943c58adEC1650577BcA68fD9"), { state: "new" });
  assert.deepEqual(recipientCheck([], known[0]!), { state: "new" });
});
