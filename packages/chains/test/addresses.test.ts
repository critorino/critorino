import assert from "node:assert/strict";
import { test } from "node:test";

import { checkAddresses, detectAddress, normalizeAddress } from "../src/addresses.ts";

const EVM = "0x927FcC1d1860E22448E7031cd74D47695178eADA";

test("EVM addresses are checksummed, and a broken checksum is refused", () => {
  assert.equal(normalizeAddress("BASE", EVM.toLowerCase(), "mainnet"), EVM);
  assert.throws(() => normalizeAddress("BASE", EVM.replace("F", "f"), "mainnet"), /fails its checksum/);
  assert.throws(() => normalizeAddress("ETHEREUM", "0x1234", "mainnet"), /40 hex characters/);
});

test("Bitcoin addresses must match the network the link is for", () => {
  assert.equal(normalizeAddress("BITCOIN", " bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq ", "mainnet"), "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
  assert.throws(() => normalizeAddress("BITCOIN", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "testnet"), /for mainnet, not testnet/);
  assert.throws(() => normalizeAddress("BITCOIN", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx", "mainnet"), /not a valid Bitcoin address/);
});

test("TRON addresses are checked against their checksum", () => {
  assert.equal(normalizeAddress("TRON", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", "mainnet"), "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t");
  assert.throws(() => normalizeAddress("TRON", "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6x", "mainnet"), /TRON addresses start with T/);
});

test("checkAddresses reports every bad address and keeps the good ones", () => {
  const { addresses, problems } = checkAddresses({ BASE: EVM.toLowerCase(), TRON: "Tnope" }, "mainnet");
  assert.deepEqual(addresses, { BASE: EVM });
  assert.equal(problems.length, 1);
  assert.equal(problems[0]?.network, "TRON");
});

test("Solana addresses are checked as wallet keys", () => {
  assert.equal(normalizeAddress("SOLANA", " HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk ", "mainnet"), "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk");
  assert.throws(() => normalizeAddress("SOLANA", "11111111111111111111111111111111", "mainnet"), /not a wallet address/);
  assert.throws(() => normalizeAddress("SOLANA", "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpq0", "mainnet"), /not a valid Solana address/);
});

test("a pasted address is matched to every offered network it is valid on", () => {
  const all = ["BITCOIN", "ETHEREUM", "BASE", "ARBITRUM", "POLYGON", "TRON", "BNB", "SOLANA"] as const;
  assert.deepEqual(detectAddress(EVM.toLowerCase(), "mainnet", all), { address: EVM, networks: ["ETHEREUM", "BASE", "ARBITRUM", "POLYGON", "BNB"] });
  assert.deepEqual(detectAddress(EVM, "testnet", ["ETHEREUM", "BASE", "BNB"]).networks, ["ETHEREUM", "BASE", "BNB"]);
  assert.deepEqual(detectAddress("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "mainnet", all).networks, ["BITCOIN"]);
  assert.throws(() => detectAddress("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", "testnet", all), /for mainnet, not testnet/);
  assert.deepEqual(detectAddress("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk", "mainnet", all).networks, ["SOLANA"]);
  assert.throws(() => detectAddress("11111111111111111111111111111111", "mainnet", all));
  assert.throws(() => detectAddress("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "mainnet", all), /not a wallet address/);
  assert.deepEqual(detectAddress("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", "mainnet", all).networks, ["TRON"]);
  assert.throws(() => detectAddress("TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6x", "mainnet", all), /TRON addresses start with T/);
  assert.throws(() => detectAddress("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdx", "mainnet", all), /Bitcoin/);
  assert.throws(() => detectAddress("hello", "mainnet", all), /not a Bitcoin, EVM, TRON, Solana or Monero address/);
  assert.throws(() => detectAddress(EVM, "mainnet", ["BITCOIN"]), /not offered here/);
});
