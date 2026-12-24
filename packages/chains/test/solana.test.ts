import assert from "node:assert/strict";
import { test } from "node:test";

import { base58Decode, base58Encode } from "@critorino/core/base58";

import {
  associatedTokenAddress,
  deriveSolanaAddresses,
  importedSolanaKey,
  isSolanaAddress,
  readTransaction,
  receivedIn,
  receivedWithReference,
  slip10,
  solanaAddressList,
  solanaKeyAt,
  type SolanaTransaction,
} from "../src/solana.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const RECIPIENT = "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk";
const PAYER = "Hh8QwFUA6MtVu1qAoq12ucvFHNwCcVTV7hpWjeY1Hztb";
const hex = (bytes: Uint8Array): string => Buffer.from(bytes).toString("hex");

test("ed25519 derivation matches the SLIP-10 test vectors", () => {
  const seed = Uint8Array.from(Buffer.from("000102030405060708090a0b0c0d0e0f", "hex"));
  assert.equal(hex(slip10(seed, [0])), "68e0fe46dfb67e368c75379acec591dad19df3cde26e63b93a8e704f1dade7a3");
  assert.equal(hex(slip10(seed, [0, 1])), "b1d0bad404bf35da785a64ca1ac54b2617211d2777696fbffaf208f746ae84f2");
});

test("addresses match what Phantom and Solflare show for the same phrase", () => {
  assert.deepEqual(deriveSolanaAddresses(PHRASE, 0, 1), [{ index: 0, address: "HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk" }]);
  assert.equal(solanaKeyAt(PHRASE, 1).address, deriveSolanaAddresses(PHRASE, 1, 1)[0]?.address);
});

test("an exported wallet key is accepted in either length and must agree with itself", () => {
  const { address, privateKey } = solanaKeyAt(PHRASE, 0);
  const secret = base58Decode(privateKey)!;
  const pair = base58Encode(Uint8Array.from([...secret, ...base58Decode(address)!]));
  assert.equal(importedSolanaKey(privateKey).address, address);
  assert.equal(importedSolanaKey(pair).address, address);
  const mismatched = base58Encode(Uint8Array.from([...secret, ...base58Decode(PAYER)!]));
  assert.throws(() => importedSolanaKey(mismatched), /do not match/);
  assert.throws(() => importedSolanaKey("not-a-key"), /base58/);
});

test("only wallet addresses pass: program-derived and small-order keys do not", () => {
  assert.equal(isSolanaAddress("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk"), true);
  assert.equal(isSolanaAddress("11111111111111111111111111111111"), false);
  assert.equal(isSolanaAddress(associatedTokenAddress("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk", USDC)), false);
  assert.equal(isSolanaAddress("0x927FcC1d1860E22448E7031cd74D47695178eADA"), false);
});

test("a pasted Solana list is checked entry by entry", () => {
  const [first, second] = deriveSolanaAddresses(PHRASE, 0, 2).map((entry) => entry.address);
  assert.deepEqual(solanaAddressList(`${first}\n${second}\n`), [first, second]);
  assert.throws(() => solanaAddressList(`${first}\n${first}`), /same address twice/);
  assert.throws(() => solanaAddressList(`${first}\nnope`), /address 2/);
});


function transfer(sol: [number, number], token?: [string, string]): SolanaTransaction {
  return {
    blockTime: 1_700_000_000,
    meta: {
      err: null,
      fee: 5000,
      preBalances: [10_000_000, sol[0]],
      postBalances: [5_000_000, sol[1]],
      preTokenBalances: token ? [{ accountIndex: 2, mint: USDC, owner: RECIPIENT, uiTokenAmount: { amount: token[0] } }] : [],
      postTokenBalances: token ? [{ accountIndex: 2, mint: USDC, owner: RECIPIENT, uiTokenAmount: { amount: token[1] } }] : [],
    },
    transaction: { signatures: ["sig"], message: { accountKeys: [{ pubkey: PAYER }, { pubkey: RECIPIENT }] } },
  };
}

test("the amount received is the recipient's own balance change, per asset", () => {
  assert.equal(receivedIn(transfer([1_000, 4_996_000]), RECIPIENT, null), 4_995_000n);
  assert.equal(receivedIn(transfer([0, 0], ["1000000", "26000000"]), RECIPIENT, USDC), 25_000_000n);
  assert.equal(receivedIn(transfer([0, 0], ["1000000", "26000000"]), RECIPIENT, "So11111111111111111111111111111111111111112"), 0n);
  assert.equal(receivedIn({ ...transfer([0, 9]), meta: { ...transfer([0, 9]).meta!, err: { InstructionError: [0, "Custom"] } } }, RECIPIENT, null), 0n);
});

test("the sender's own outgoing amount excludes the network fee", () => {
  assert.equal(receivedIn(transfer([0, 4_995_000]), PAYER, null), -4_995_000n);
});

test("payments are found by reference, and each transaction is fetched once", async () => {
  const calls: string[] = [];
  const fetcher = async (_url: string, init?: RequestInit): Promise<Response> => {
    const { method } = JSON.parse(String(init?.body)) as { method: string };
    calls.push(method);
    const result = method === "getSignaturesForAddress"
      ? [{ signature: "good", err: null, blockTime: 1 }, { signature: "failed", err: { x: 1 }, blockTime: 1 }]
      : transfer([0, 0], ["0", "25000000"]);
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
  };
  const seen = new Map<string, bigint>();
  const watch = { urls: ["https://rpc.example"], reference: "ref", recipient: RECIPIENT, mint: USDC, seen, fetcher };
  assert.equal(await receivedWithReference(watch), 25_000_000n);
  assert.equal(await receivedWithReference(watch), 25_000_000n);
  assert.deepEqual(calls, ["getSignaturesForAddress", "getTransaction", "getSignaturesForAddress"]);
});

test("a transaction in a newer format is read with the version the endpoint names", async () => {
  const versions: number[] = [];
  const fetcher = async (_url: string, init?: RequestInit): Promise<Response> => {
    const { params } = JSON.parse(String(init?.body)) as { params: [string, { maxSupportedTransactionVersion: number }] };
    const version = params[1].maxSupportedTransactionVersion;
    versions.push(version);
    const body = version < 2
      ? { jsonrpc: "2.0", id: 1, error: { code: -32015, message: 'Transaction version (2) is not supported by the requesting client. Please try the request again with the following configuration parameter: "maxSupportedTransactionVersion": 2' } }
      : { jsonrpc: "2.0", id: 1, result: transfer([0, 7]) };
    return new Response(JSON.stringify(body));
  };
  const tx = await readTransaction(["https://rpc.example"], "sig", fetcher);
  assert.deepEqual(versions, [1, 2]);
  assert.equal(tx && receivedIn(tx, RECIPIENT, null), 7n);
});
