import assert from "node:assert/strict";
import { test } from "node:test";

import {
  KeyError,
  assertWatchOnlyKey,
  deriveAddresses,
  generateMnemonic,
  importedBitcoinKey,
  importedEvmKey,
  importedTronKey,
  isBitcoinAddress,
  isTronAddress,
  isValidMnemonic,
  parseHexPrivateKey,
  publicKeysFromMnemonic,
  spendingKeyAt,
  tronToHex,
} from "../src/keys.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const EVM_XPUB = "xpub6EF8jXqFeFEW5bwMU7RpQtHkzE4KJxcqJtvkCjJumzW8CPpacXkb92ek4WzLQXjL93HycJwTPUAcuNxCqFPKKU5m5Z2Vq4nCyh5CyPeBFFr";
const TRON_XPUB = "xpub6EuK4CZWW5urEHdwAVDdDw327danAtccFcrXYvgf1DHrPXRwErt36xStQ2PNhn4hpwzPbzJ8pJVpewgChRnSs59q5Ay61GCfQZKUe71gbLq";
const ZPUB = "zpub6rFR7y4Q2AijBEqTUquhVz398htDFrtymD9xYYfG1m4wAcvPhXNfE3EfH1r1ADqtfSdVCToUG868RvUUkgDKf31mGDtKsAYz2oz2AGutZYs";
const VPUB = "vpub5Y6cjg78GGuNLsaPhmYsiw4gYX3HoQiRBiSwDaBXKUafCt9bNwWQiitDk5VZ5BVxYnQdwoTyXSs2JHRPAgjAvtbBrf8ZhDYe2jWAqvZVnsc";

test("public keys match the published BIP-44 and BIP-84 vectors", () => {
  assert.deepEqual(publicKeysFromMnemonic(PHRASE), { mainnet: true, evmXpub: EVM_XPUB, tronXpub: TRON_XPUB, btcXpub: ZPUB });
  assert.equal(publicKeysFromMnemonic(PHRASE, { mainnet: false }).btcXpub, VPUB);
});

test("watch-only derivation matches the addresses already handed to customers", () => {
  assert.deepEqual(deriveAddresses("EVM", EVM_XPUB, 0, 2).map((entry) => entry.address),
    ["0x9858EfFD232B4033E47d90003D41EC34EcaEda94", "0x6Fac4D18c912343BF86fa7049364Dd4E424Ab9C0"]);
  assert.deepEqual(deriveAddresses("TRON", TRON_XPUB, 0, 2).map((entry) => entry.address),
    ["TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH", "TSeJkUh4Qv67VNFwY8LaAxERygNdy6NQZK"]);
  assert.deepEqual(deriveAddresses("BITCOIN", ZPUB, 0, 2).map((entry) => entry.address),
    ["bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g"]);
  assert.deepEqual(deriveAddresses("BITCOIN", VPUB, 0, 2).map((entry) => entry.address),
    ["tb1q6rz28mcfaxtmd6v789l9rrlrusdprr9pqcpvkl", "tb1qd7spv5q28348xl4myc8zmh983w5jx32cjhkn97"]);
});

test("a derivation range starts where asked and keeps its index", () => {
  assert.deepEqual(deriveAddresses("EVM", EVM_XPUB, 1, 1), [{ index: 1, address: "0x6Fac4D18c912343BF86fa7049364Dd4E424Ab9C0" }]);
});

test("the spending key for an index controls the watched address at that index", () => {
  assert.equal(spendingKeyAt(PHRASE, "EVM", 1).address, "0x6Fac4D18c912343BF86fa7049364Dd4E424Ab9C0");
  assert.equal(spendingKeyAt(PHRASE, "TRON", 1).address, "TSeJkUh4Qv67VNFwY8LaAxERygNdy6NQZK");
  assert.equal(spendingKeyAt(PHRASE, "BITCOIN", 1).address, "bc1qnjg0jd8228aq7egyzacy8cys3knf9xvrerkf9g");
  assert.equal(spendingKeyAt(PHRASE, "BITCOIN", 1, { mainnet: false }).address, "tb1qd7spv5q28348xl4myc8zmh983w5jx32cjhkn97");
});

test("phrases are accepted with stray spacing and capitals", () => {
  assert.equal(spendingKeyAt(`  ${PHRASE.toUpperCase().replace(/ /g, "   ")} `, "EVM", 0).address, "0x9858EfFD232B4033E47d90003D41EC34EcaEda94");
});

test("new phrases are valid and have the requested length", () => {
  assert.equal(generateMnemonic().split(" ").length, 12);
  assert.equal(generateMnemonic(24).split(" ").length, 24);
  assert.ok(isValidMnemonic(generateMnemonic()));
  assert.ok(!isValidMnemonic("abandon abandon abandon"));
});

test("a watch session refuses private material", () => {
  assert.throws(() => assertWatchOnlyKey(PHRASE), KeyError);
  assert.throws(() => assertWatchOnlyKey("xprv9s21ZrQH143K3QTDL4LXw2F7HEK3wJUD2nW2nRk4stbPy6cq3jPPqjiChkVvvNKmPGJxWUtg6LnF5kejMRNNU3TGtRBeJgk33yuGBxrMPHi"), KeyError);
  assert.throws(() => deriveAddresses("EVM", "not a key"), KeyError);
  assert.throws(() => deriveAddresses("BITCOIN", EVM_XPUB.replace("xpub", "qpub")), KeyError);
});

test("imported keys resolve to their own addresses on each chain", () => {
  const evm = spendingKeyAt(PHRASE, "EVM", 0);
  assert.equal(importedEvmKey(evm.privateKey).address, evm.address);
  assert.equal(importedEvmKey(evm.privateKey.slice(2)).index, null);
  const tron = spendingKeyAt(PHRASE, "TRON", 0);
  assert.equal(importedTronKey(tron.privateKey).address, tron.address);
});

test("a pasted phrase or a short string is refused as a private key", () => {
  assert.throws(() => parseHexPrivateKey(PHRASE), /recovery phrase/);
  assert.throws(() => parseHexPrivateKey("0x1234"), /64 hexadecimal/);
  assert.throws(() => parseHexPrivateKey(`0x${"0".repeat(64)}`), /valid range/);
});

test("WIF keys are checked against the console's network", () => {
  const wif = "L4rK1yDtCWekvXuE6oXD9jCYfFNV2cWRpVuPLBcCU2z8TrisoyY1";
  const key = importedBitcoinKey(wif, true);
  assert.match(key.address, /^bc1q/);
  assert.throws(() => importedBitcoinKey(wif, false), /mainnet/);
  assert.throws(() => importedBitcoinKey("not-a-key", true), /not a valid WIF/);
});

test("TRON addresses are checksum-verified", () => {
  const hex = tronToHex("TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH");
  assert.match(hex, /^41[0-9a-f]{40}$/);
  assert.ok(isTronAddress("TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH"));
  assert.ok(!isTronAddress("TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdJ"));
  assert.ok(!isTronAddress("0x9858EfFD232B4033E47d90003D41EC34EcaEda94"));
});

test("Bitcoin destinations are validated for the right network", () => {
  assert.ok(isBitcoinAddress("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", true));
  assert.ok(!isBitcoinAddress("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", false));
  assert.ok(!isBitcoinAddress("bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyv", true));
});
