import assert from "node:assert/strict";
import { test } from "node:test";

import { chainEnvFrom, DEFAULT_LINK_TTL_MS, overridesFrom, readShortLink, SelfhostError, switchFrom } from "../src/selfhost.ts";

const encode = (payload: object): string => Buffer.from(JSON.stringify(payload)).toString("base64url");
const noProblem = (): null => null;

test("a short link takes its expiry from the deadline, or one day", () => {
  assert.deepEqual(readShortLink(encode({ o: "CRT-4KTQ-9WHM", e: 2_000 }), 1_000), { order: "CRT-4KTQ-9WHM", expiresAt: 2_000 });
  assert.equal(readShortLink(encode({ o: "CRT-4KTQ-9WHM", e: null }), 1_000).expiresAt, 1_000 + DEFAULT_LINK_TTL_MS);
});

test("any order reference the link format accepts can be shortened", () => {
  for (const order of ["CRT-4KTQ-9WHM", "JUL-200731262046", "INV-42", "a1"]) assert.equal(readShortLink(encode({ o: order }), 1).order, order);
});

test("malformed, unsafe and expired payloads are refused", () => {
  for (const encoded of ["!!!", "", encode({ o: "../server" }), encode({ o: "-lead" }), encode({ o: "CRT-4KTQ-9WHM", e: 5 }), encode({ o: "CRT-4KTQ-9WHM", e: "soon" }), encode([1])]) {
    assert.throws(() => readShortLink(encoded, 10), SelfhostError, encoded);
  }
});

test("only operator overrides are read, and a bad contract is refused", () => {
  const overrides = overridesFrom({ CRITORINO_BASE_RPC: "https://a.example, https://b.example", CRITORINO_TRON_USDT_TOKEN: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t", CRITORINO_CHAIN_ENV: "testnet", OTHER: "x" }, noProblem);
  assert.deepEqual(overrides, { BASE: { rpcUrls: ["https://a.example", "https://b.example"] }, TRON: { tokens: { USDT: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t" } } });
  assert.throws(() => overridesFrom({ CRITORINO_ETHEREUM_USDC_TOKEN: "0xabc" }, () => "bad checksum"), SelfhostError);
  for (const url of ["ftp://x", "http://rpc.example", "http://localhost.evil.example"]) assert.throws(() => overridesFrom({ CRITORINO_BASE_RPC: url }, noProblem), SelfhostError, url);
  assert.deepEqual(overridesFrom({ CRITORINO_BASE_RPC: "http://127.0.0.1:8545" }, noProblem), { BASE: { rpcUrls: ["http://127.0.0.1:8545"] } });
});

test("a mistyped network or switch is refused, not guessed", () => {
  assert.deepEqual([undefined, "", "mainnet", " Testnet "].map(chainEnvFrom), ["mainnet", "mainnet", "mainnet", "testnet"]);
  assert.throws(() => chainEnvFrom("test"), SelfhostError);
  assert.deepEqual([undefined, "", "0", "off", "1", "On", "true"].map((value) => switchFrom("X", value)), [false, false, false, false, true, true, true]);
  assert.throws(() => switchFrom("X", "onn"), SelfhostError);
});
