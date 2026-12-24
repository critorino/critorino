import assert from "node:assert/strict";
import { test } from "node:test";

import { newDeviceKey, openWithKey, parseSealedVault, sealWithKey, sealWithPassphrase, unlockKey, VaultError } from "../src/vault.ts";

const FAST = 100_000;
const SECRET = JSON.stringify({ keys: { evmXpub: "xpub-example" } });

test("a passphrase vault opens with the same passphrase", async () => {
  const vault = await sealWithPassphrase(SECRET, "correct horse battery", FAST);
  assert.equal(await openWithKey(vault, await unlockKey(vault, "correct horse battery")), SECRET);
});

test("a wrong passphrase is refused, not decoded into garbage", async () => {
  const vault = await sealWithPassphrase(SECRET, "correct horse battery", FAST);
  await assert.rejects(openWithKey(vault, await unlockKey(vault, "correct horse batterY")), VaultError);
});

test("the stored record never contains the plaintext", async () => {
  const vault = await sealWithPassphrase(SECRET, "correct horse battery", FAST);
  assert.ok(!JSON.stringify(vault).includes("xpub-example"));
});

test("a changed ciphertext is refused", async () => {
  const vault = await sealWithPassphrase(SECRET, "correct horse battery", FAST);
  const bytes = atob(vault.data);
  const flipped = btoa(String.fromCharCode(bytes.charCodeAt(0) ^ 1) + bytes.slice(1));
  await assert.rejects(openWithKey({ ...vault, data: flipped }, await unlockKey(vault, "correct horse battery")), VaultError);
});

test("two seals of the same data differ", async () => {
  const one = await sealWithPassphrase(SECRET, "correct horse battery", FAST);
  const two = await sealWithPassphrase(SECRET, "correct horse battery", FAST);
  assert.notEqual(one.data, two.data);
  assert.notEqual(one.kdf?.salt, two.kdf?.salt);
});

test("short passphrases are refused", async () => {
  await assert.rejects(sealWithPassphrase(SECRET, "short", FAST), VaultError);
});

test("a device key vault opens with that key only", async () => {
  const key = await newDeviceKey();
  const vault = await sealWithKey(SECRET, key, "device");
  assert.equal(await openWithKey(vault, key), SECRET);
  await assert.rejects(openWithKey(vault, await newDeviceKey()), VaultError);
});

test("files that are not vaults, or weakened ones, are refused", () => {
  assert.throws(() => parseSealedVault({ v: 1 }), VaultError);
  assert.throws(() => parseSealedVault({ v: 2, protection: "passphrase", kdf: null, iv: "a", data: "b" }), VaultError);
  assert.throws(() => parseSealedVault({ v: 2, protection: "passphrase", kdf: { name: "PBKDF2", hash: "SHA-256", iterations: 1000, salt: "a" }, iv: "a", data: "b" }), VaultError);
});
