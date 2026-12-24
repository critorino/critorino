import assert from "node:assert/strict";
import { test } from "node:test";

import { ed25519 } from "@noble/curves/ed25519.js";

import { base58Decode } from "@critorino/core/base58";

import { approvedBy } from "./approved.ts";
import { ASSOCIATED_TOKEN_PROGRAM, associatedTokenAddress, solanaKeyAt, TOKEN_PROGRAM } from "../src/solana.ts";
import { compileMessage, createTokenAccountIdempotent, SYSTEM_PROGRAM, signTransaction, sweepSolana, systemTransfer, tokenTransferChecked } from "../src/solana-send.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BLOCKHASH = "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N";

test("program ids are the ones deployed on mainnet", () => {
  assert.equal(ASSOCIATED_TOKEN_PROGRAM, "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
  assert.equal(TOKEN_PROGRAM, "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
});

test("token accounts derive to the address mainnet uses", () => {
  assert.equal(associatedTokenAddress("F94DFeuR5EaPSnhZKMX5zSVFj771VBYY7iKYjhFPL1qQ", USDC), "7awPsmLmvSPiwJ7cdDX4L1aG38TfbsUBDCdbj85kXGS6");
});

test("a SOL transfer encodes the instruction index and the amount little-endian", () => {
  const data = systemTransfer("HAgk14JpMQLgt6rVgv7cBQFJWFto5Dqxi472uT3DKpqk", "Hh8QwFUA6MtVu1qAoq12ucvFHNwCcVTV7hpWjeY1Hztb", 0x0102030405n).data;
  assert.deepEqual([...data], [2, 0, 0, 0, 5, 4, 3, 2, 1, 0, 0, 0]);
});

test("accounts are ordered fee payer, signers, writable, read-only, with a matching header", () => {
  const owner = solanaKeyAt(PHRASE, 1);
  const payer = solanaKeyAt(PHRASE, 0);
  const destination = solanaKeyAt(PHRASE, 2).address;
  const source = associatedTokenAddress(owner.address, USDC);
  const message = compileMessage(payer.address, [
    createTokenAccountIdempotent(payer.address, destination, USDC),
    tokenTransferChecked(source, USDC, associatedTokenAddress(destination, USDC), owner.address, 1_000_000n, 6),
  ], BLOCKHASH);
  const bytes = message.bytes;
  assert.deepEqual([...bytes.slice(0, 3)], [2, 1, 5]);
  const count = bytes[3] ?? 0;
  const keys = Array.from({ length: count }, (_, index) => Buffer.from(bytes.slice(4 + index * 32, 36 + index * 32)).toString("hex"));
  const hex = (key: string): string => Buffer.from(base58Decode(key)!).toString("hex");
  assert.equal(keys[0], hex(payer.address));
  assert.equal(keys[1], hex(owner.address));
  assert.deepEqual(message.signers, [payer.address, owner.address]);
  const readonly = new Set(keys.slice(count - 5));
  for (const program of [USDC, destination, SYSTEM_PROGRAM, TOKEN_PROGRAM, ASSOCIATED_TOKEN_PROGRAM]) assert.ok(readonly.has(hex(program)), program);
});

test("each signer signs the exact message, and a dry run carries empty signatures", () => {
  const from = solanaKeyAt(PHRASE, 0);
  const message = compileMessage(from.address, [systemTransfer(from.address, solanaKeyAt(PHRASE, 1).address, 5n)], BLOCKHASH);
  const signed = signTransaction(message, [from]);
  assert.equal(signed[0], 1);
  assert.ok(ed25519.verify(signed.slice(1, 65), message.bytes, base58Decode(from.address)!));
  assert.deepEqual([...signTransaction(message, null).slice(1, 65)], new Array(64).fill(0));
  assert.throws(() => signTransaction(message, [solanaKeyAt(PHRASE, 3)]), /No key was given/);
});

test("the phone's approval sends the same transaction as the key itself, for SOL and for a token", async () => {
  const [owner, payer] = [solanaKeyAt(PHRASE, 1), solanaKeyAt(PHRASE, 0)];
  for (const mint of [null, USDC]) {
    const [byKey, byPhone] = await Promise.all([[owner, payer], approvedBy([owner, payer])].map(async ([from, fees]) => {
      const sent: string[] = [];
      const answers: Record<string, (params: unknown[]) => unknown> = {
        getLatestBlockhash: () => ({ value: { blockhash: BLOCKHASH } }),
        getBalance: () => ({ value: 1_000_000_000 }),
        getFeeForMessage: () => ({ value: 5_000 }),
        getMultipleAccounts: ([places]) => ({ value: (places as string[]).map((place) => (place === associatedTokenAddress(owner.address, USDC) ? { lamports: 2_039_280, owner: TOKEN_PROGRAM, data: { parsed: { info: { tokenAmount: { amount: "45000000" } } } } } : null)) }),
        simulateTransaction: () => ({ value: { err: null } }),
        sendTransaction: (params) => { sent.push(String(params[0])); return "5".repeat(87); },
        getSignatureStatuses: () => ({ value: [{ err: null, confirmationStatus: "confirmed" }] }),
      };
      const fetcher = (async (_url: unknown, init?: RequestInit) => {
        const { id, method, params } = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] };
        return new Response(JSON.stringify({ jsonrpc: "2.0", id, result: answers[method]!(params) }));
      }) as typeof fetch;
      const [entry] = await sweepSolana({ urls: ["https://solana.test"], keys: [from!], destination: solanaKeyAt(PHRASE, 9).address, mint, decimals: mint ? 6 : 9, asset: mint ? "USDC" : "SOL", feeWallet: mint ? fees! : null, dryRun: false, fetcher, sleep: async () => {} });
      assert.equal(entry?.status, "sent", entry?.reason);
      return sent;
    }));
    assert.equal(byKey?.length, 1);
    assert.deepEqual(byPhone, byKey);
  }
});
