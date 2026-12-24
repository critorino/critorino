import assert from "node:assert/strict";
import { test } from "node:test";
import { getAddress } from "ethers";

import { networksFor } from "@critorino/core/networks";

import { MULTICALL3_ADDRESS } from "../src/evm.ts";

const CANONICAL: Record<string, Record<string, string>> = {
  ETHEREUM: { USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
  BASE: { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", USDT: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2" },
  POLYGON: { USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F" },
  ARBITRUM: { USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9" },
  BNB: { USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", USDT: "0x55d398326f99059fF775485246999027B3197955" },
};

test("every shipped EVM token contract carries a valid EIP-55 checksum", () => {
  for (const env of ["mainnet", "testnet"] as const) {
    for (const network of networksFor(env).filter((entry) => entry.kind === "EVM")) {
      for (const [asset, address] of Object.entries(network.tokens)) {
        assert.equal(getAddress(address.toLowerCase()), address, `${env} ${network.id} ${asset}`);
      }
    }
  }
});

test("mainnet stablecoin contracts are the issuers' canonical deployments", () => {
  const mainnet = networksFor("mainnet");
  for (const [id, tokens] of Object.entries(CANONICAL)) {
    const network = mainnet.find((entry) => entry.id === id);
    assert.ok(network, `${id} is missing`);
    for (const [asset, address] of Object.entries(tokens)) {
      if (network.tokens[asset] !== undefined) assert.equal(network.tokens[asset], address, `${id} ${asset}`);
    }
  }
});

test("Multicall3 is at its deterministic cross-chain address", () => {
  assert.equal(MULTICALL3_ADDRESS, "0xcA11bde05977b3631167028862bE2a173976CA11");
});
