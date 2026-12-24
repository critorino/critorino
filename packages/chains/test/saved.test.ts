import assert from "node:assert/strict";
import { test } from "node:test";

import { HDNodeWallet, Mnemonic } from "ethers";

import { spendingKeyAt } from "../src/keys.ts";
import { savedKeyAt, takeSpendingKeys } from "../src/saved.ts";
import { solanaKeyAt } from "../src/solana.ts";
import type { ChainKind } from "../src/types.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const KINDS: ChainKind[] = ["EVM", "TRON", "BITCOIN", "SOLANA"];
const byPhrase = (kind: ChainKind, index: number, mainnet = true) => (kind === "SOLANA" ? solanaKeyAt(PHRASE, index) : spendingKeyAt(PHRASE, kind, index, { mainnet }));
const families = (mainnet = true) => KINDS.map((kind) => ({ kind, first: byPhrase(kind, 0, mainnet).address }));

test("a saved key gives the same keys as the phrase", () => {
  for (const mainnet of [true, false]) {
    const saved = JSON.parse(JSON.stringify(takeSpendingKeys(PHRASE, families(mainnet), mainnet)));
    for (const kind of KINDS) for (const index of [0, 1, 7, 999]) assert.deepEqual(savedKeyAt(saved, kind, index), byPhrase(kind, index, mainnet), `${kind} ${index}`);
  }
});

test("a saved key reaches neither the phrase nor another network", () => {
  const saved = takeSpendingKeys(PHRASE, families().slice(0, 1), true);
  assert.throws(() => savedKeyAt(saved, "TRON", 0), /No key is saved/);
  const text = JSON.stringify(saved);
  const root = HDNodeWallet.fromSeed(Mnemonic.fromPhrase(PHRASE).computeSeed());
  for (const secret of [PHRASE.split(" ")[0]!, root.extendedKey, root.derivePath("m/44'/60'").extendedKey]) assert.ok(!text.includes(secret));
});

test("a phrase from another wallet saves nothing", () => {
  assert.throws(() => takeSpendingKeys("legal winner thank year wave sausage worth useful legal winner thank yellow", families(), true), /Nothing was saved/);
  assert.throws(() => takeSpendingKeys(PHRASE, [], true), /at least one/);
});
