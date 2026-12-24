import assert from "node:assert/strict";
import { test } from "node:test";

import { getAddress } from "ethers";

import { carries, decimalsFor, explorerLink, networksFor, sellableNetworks } from "../src/networks.ts";

test("every EVM token contract carries a valid EIP-55 checksum", () => {
  for (const env of ["mainnet", "testnet"] as const) {
    for (const network of networksFor(env).filter((entry) => entry.kind === "EVM")) {
      for (const [asset, contract] of Object.entries(network.tokens)) {
        assert.equal(getAddress(contract.toLowerCase()), contract, `${env} ${network.id} ${asset}`);
      }
    }
  }
});

test("USDT on Base, Arbitrum and Polygon is watched but never sold", () => {
  for (const network of networksFor("mainnet").filter((entry) => ["BASE", "ARBITRUM", "POLYGON"].includes(entry.id))) {
    assert.ok(!network.assets.includes("USDT"));
    assert.ok(network.tokens["USDT"]);
  }
});

test("BNB Smart Chain takes payments on mainnet, and only BNB itself on its testnet", () => {
  const main = sellableNetworks(networksFor("mainnet")).find((network) => network.id === "BNB");
  assert.equal(main?.chainId, 56);
  assert.ok(main && carries(main, "USDC") && carries(main, "USDT") && carries(main, "BNB"));
  const test = sellableNetworks(networksFor("testnet")).find((network) => network.id === "BNB");
  assert.equal(test?.chainId, 97);
  assert.ok(test && carries(test, "BNB") && !carries(test, "USDT"));
});

test("BNB Chain stablecoins use 18 decimals, elsewhere 6", () => {
  const networks = networksFor("mainnet");
  assert.equal(decimalsFor(networks.find((network) => network.id === "BNB")!, "USDT"), 18);
  assert.equal(decimalsFor(networks.find((network) => network.id === "TRON")!, "USDT"), 6);
});

test("custom RPC endpoints replace the defaults for that network only", () => {
  const networks = networksFor("mainnet", { rpcUrls: { BASE: ["https://my-node.example"] } });
  assert.deepEqual(networks.find((network) => network.id === "BASE")?.rpcUrls, ["https://my-node.example"]);
  assert.notDeepEqual(networks.find((network) => network.id === "ETHEREUM")?.rpcUrls, ["https://my-node.example"]);
});

test("explorer links fill in the encoded value", () => {
  const tron = networksFor("mainnet").find((network) => network.id === "TRON")!;
  assert.equal(explorerLink(tron, "tx", "abc"), "https://tronscan.org/#/transaction/abc");
});
