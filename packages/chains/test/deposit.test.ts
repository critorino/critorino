import assert from "node:assert/strict";
import { test } from "node:test";

import { networksFor } from "@critorino/core/networks";

import { DIP_MS, firstAnswer, readBalance, readBalances, trackBalance, usesReference } from "../src/deposit.ts";

const mainnet = networksFor("mainnet");
const net = (id: string) => mainnet.find((network) => network.id === id)!;

const reply = (body: unknown): typeof fetch => async () => new Response(JSON.stringify(body), { status: 200 });

test("Bitcoin reading separates the mempool from the chain", async () => {
  const reading = await readBalance(
    { network: net("BITCOIN"), address: "bc1qexample", token: null },
    reply({ chain_stats: { funded_txo_sum: 1000 }, mempool_stats: { funded_txo_sum: 250 } }),
  );
  assert.deepEqual(reading, { total: 1250n, unconfirmed: 250n });
});

test("EVM token balance is read with balanceOf and an empty result is zero", async () => {
  let sent = "";
  const fetcher: typeof fetch = async (_url, init) => {
    sent = String(init?.body);
    return new Response(JSON.stringify({ result: "0x" }));
  };
  const reading = await readBalance({ network: net("BASE"), address: "0x" + "ab".repeat(20), token: "0x" + "cd".repeat(20) }, fetcher);
  assert.deepEqual(reading, { total: 0n, unconfirmed: 0n });
  assert.match(sent, /0x70a08231/);
});

test("an unreadable source is null, never zero", async () => {
  const failing: typeof fetch = async () => new Response("down", { status: 502 });
  assert.equal(await readBalance({ network: net("ETHEREUM"), address: "0x" + "ab".repeat(20), token: null }, failing), null);
  assert.equal(await readBalance({ network: net("TRON"), address: "T", token: null }, reply({ success: false })), null);
});

test("TRON reads the token entry by contract", async () => {
  const token = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
  const reading = await readBalance({ network: net("TRON"), address: "T", token }, reply({ success: true, data: [{ balance: 5, trc20: [{ [token]: "4200000" }] }] }));
  assert.deepEqual(reading, { total: 4200000n, unconfirmed: 0n });
});

test("Solana is read by reference only", async () => {
  assert.equal(await readBalance({ network: net("SOLANA"), address: "x", token: null }, reply({})), null);
  assert.equal(usesReference({ network: net("SOLANA"), address: "x", token: null, reference: "r" }), true);
  assert.equal(usesReference({ network: net("BASE"), address: "x", token: null, reference: "r" }), false);
});

test("arrival is measured from the first reading; a lower balance counts only once it stays lower", () => {
  const start = { baseline: 500n, dip: null };
  const total = (value: bigint) => ({ total: value, unconfirmed: 0n });
  assert.deepEqual(trackBalance({ baseline: null, dip: null }, total(500n), 0), { baseline: 500n, dip: null, arrived: null });
  assert.deepEqual(trackBalance(start, total(800n), 0), { baseline: 500n, dip: null, arrived: 300n });
  const dipped = trackBalance(start, total(100n), 1_000);
  assert.deepEqual(dipped, { baseline: 500n, dip: { total: 100n, at: 1_000 }, arrived: null });
  assert.deepEqual(trackBalance(dipped, total(500n), 20_000), { baseline: 500n, dip: null, arrived: 0n });
  assert.deepEqual(trackBalance(dipped, total(150n), 1_000 + DIP_MS), { baseline: 100n, dip: null, arrived: 50n });
});

const NOW = 1_800_000_000_000;
const hex = (value: bigint | number) => value.toString(16).padStart(64, "0");
function multicall(blockTime: number, balances: (bigint | null)[]): string {
  const values = [BigInt(blockTime), ...balances];
  const tails = values.map((value) => (value === null ? hex(0) + hex(64) + hex(0) : hex(1) + hex(64) + hex(32) + hex(value)));
  let offset = values.length * 32;
  const heads = tails.map((tail) => {
    const head = hex(offset);
    offset += tail.length / 2;
    return head;
  });
  return `0x${hex(32)}${hex(values.length)}${heads.join("")}${tails.join("")}`;
}

test("many EVM balances come from one request, and an unreadable one stays unknown", async () => {
  const calls: string[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    calls.push(String(url));
    const { params } = JSON.parse(String(init.body)) as { params: [{ to: string; data: string }] };
    assert.equal(params[0].to, "0xcA11bde05977b3631167028862bE2a173976CA11");
    assert.match(params[0].data, /^0x82ad56cb/);
    return Response.json({ jsonrpc: "2.0", id: 1, result: multicall(NOW / 1000 - 5, [7n, null, 9n]) });
  }) as typeof fetch;
  const address = `0x${"ab".repeat(20)}`;
  const read = await readBalances(net("BASE"), [{ address, token: null }, { address, token: `0x${"cd".repeat(20)}` }, { address, token: null }], fetcher, NOW);
  assert.deepEqual(read, [{ total: 7n, unconfirmed: 0n, blockTime: NOW / 1000 - 5 }, null, { total: 9n, unconfirmed: 0n, blockTime: NOW / 1000 - 5 }]);
  assert.equal(calls.length, 1);
});

test("other networks are read one by one, whatever else the caller's records carry", async () => {
  const record = { network: "BITCOIN", address: "bc1qexample", token: null };
  const read = await readBalances(net("BITCOIN"), [record, record], reply({ chain_stats: { funded_txo_sum: 5 } }), NOW);
  assert.deepEqual(read, [{ total: 5n, unconfirmed: 0n }, { total: 5n, unconfirmed: 0n }]);
});

test("a node that stopped following the network is skipped for the next one", async () => {
  const network = net("BASE");
  const fetcher = (async (url: string) => Response.json({ jsonrpc: "2.0", id: 1, result: String(url) === network.rpcUrls[0] ? multicall(NOW / 1000 - 600, [1n]) : multicall(NOW / 1000 - 2, [2n]) })) as typeof fetch;
  assert.equal((await readBalances(network, [{ address: `0x${"ab".repeat(20)}`, token: null }], fetcher, NOW))[0]?.total, 2n);
  const stuck = (async () => Response.json({ jsonrpc: "2.0", id: 1, result: multicall(NOW / 1000 - 600, [1n]) })) as typeof fetch;
  assert.deepEqual(await readBalances(network, [{ address: `0x${"ab".repeat(20)}`, token: null }], stuck, NOW), [null]);
});

test("a service that stalls is overtaken by the next one, and one that answers in time is the only one asked", async () => {
  const asked: string[] = [];
  const later = (value: string | null, ms: number): Promise<string | null> => new Promise((done) => setTimeout(() => done(value), ms));
  const ask = (answers: Record<string, [string | null, number]>) => (url: string) => { asked.push(url); return later(...answers[url]!); };
  const from = Date.now();
  assert.equal(await firstAnswer(["slow", "quick"], ask({ slow: ["late", 2_000], quick: ["yes", 5] }), 40), "yes");
  assert.ok(Date.now() - from < 1_000);
  asked.length = 0;
  assert.equal(await firstAnswer(["quick", "other"], ask({ quick: ["yes", 5], other: ["no", 5] }), 200), "yes");
  await later(null, 250);
  assert.deepEqual(asked, ["quick"]);
  asked.length = 0;
  assert.equal(await firstAnswer(["down", "slow"], ask({ down: [null, 1], slow: ["yes", 80] }), 20), "yes");
  assert.deepEqual(asked, ["down", "slow"]);
  assert.equal(await firstAnswer(["a", "b"], ask({ a: [null, 60], b: [null, 1] }), 20), null);
  assert.equal(await firstAnswer(["a"], async () => { throw new Error("down"); }), null);
  assert.equal(await firstAnswer([], async () => "x"), null);
});
