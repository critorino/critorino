import assert from "node:assert/strict";
import { test } from "node:test";

import { availableCoins, createPayload, decodePayload, dueInCoin, encodePayload, type CreatePayloadOptions } from "../src/paylink.ts";

const EVM = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const base: CreatePayloadOptions = {
  amountUsd: "24.99", label: "Ana Ceramics", addresses: { BASE: EVM, ETHEREUM: EVM, BITCOIN: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq" }, index: 0, chainEnv: "mainnet", expiresAt: 1_800_000_000_000, orderNumber: "WC-1",
  fixed: { BTC: ["0.00026031", "BITCOIN"], USDC: ["24.99", "BASE"] },
};

test("a link with fixed amounts asks for exactly those, whatever the price, and only on the networks being watched", () => {
  const payload = decodePayload(encodePayload(createPayload(base)));
  assert.deepEqual(availableCoins(payload), [{ coin: "BTC", rails: ["BITCOIN"] }, { coin: "USDC", rails: ["BASE"] }]);
  assert.equal(dueInCoin(payload, "BTC", 1), "0.00026031");
  assert.equal(dueInCoin(payload, "USDC", null), "24.99");
  assert.throws(() => dueInCoin(payload, "ETH", 3000), /cannot be paid in ETH/);
});

test("fixed amounts that could not be paid are refused when made and when opened", () => {
  for (const change of [{ fixed: { USDC: ["24.99", "POLYGON"] } }, { fixed: { USDC: ["0", "BASE"] } }, { fixed: { USDC: ["24.99"] } }, { fixed: {} }, { fixed: { DOGE: ["1", "BASE"] } }, { fixed: { BTC: ["1", "BASE"] } }, { expiresAt: null }, { coin: "USDC" }]) {
    assert.throws(() => createPayload({ ...base, ...change } as CreatePayloadOptions), JSON.stringify(change));
  }
  const tampered = { ...createPayload(base), z: { USDC: ["1e2", "BASE"] } };
  assert.throws(() => decodePayload(encodePayload(tampered as never)), /cannot be paid/);
});
