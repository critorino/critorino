import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { bytesToHex } from "@noble/hashes/utils.js";

import { isMoneroAddress, moneroAddressAt, moneroFromPhrase, moneroFromViewKey, moneroReader, moneroSeed, provenMoneroAmount, readMoneroAddress, readMoneroTransaction, type MoneroTransaction } from "../src/monero.ts";
import { moneroHeight, moneroTransaction, scanMonero, waitingMonero } from "../src/monero-node.ts";
import { blockBefore, followMonero, isUsable } from "../src/monero-watch.ts";
import { payMonero } from "./monero-sender.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const real = JSON.parse(readFileSync(new URL("monero-donations.json", import.meta.url), "utf8")) as {
  address: string; viewKey: string; subaddress: { index: number; address: string };
  payments: { index: number; amount: string; id: string; height: number; pruned: string; prunableHash: string }[];
};
const FIRST_80 = Array.from({ length: 80 }, (_, index) => index);
const fund = moneroFromViewKey(real.address, real.viewKey, true);

test("the 12 words give the keys a hardware wallet gives", () => {
  // From the tests of the Monero app of the most used hardware wallet, for these same words.
  const watch = moneroFromPhrase(PHRASE);
  assert.equal(watch.view, "0f3fe25d0c6d4c94dde0c0bcc214b233e9c72927f813728b0f01f28f9d5e1201");
  assert.equal(watch.spend, "dae41d6b13568fdd71ec3d20c2f614c65fe819f36ca5da8d24df3bd89b2bad9d");
  assert.equal(moneroAddressAt(watch, 0, false), "5A8FgbMkmG2e3J41sBdjvjaBUyz8qHohsQcGtRf63qEUTMBvmA45fpp5pSacMdSg7A3b71RejLzB8EkGbfjp5PELVHCRUaE");
});

test("the 25 words open the same wallet anywhere", async () => {
  const words = await moneroSeed(PHRASE);
  assert.equal(words.length, 25);
  // Read back the way a Monero wallet does: three words are four bytes of the private spend key.
  const { MONERO_WORDS: list } = await import("../src/monero-words.ts");
  const at = words.map((word) => list.indexOf(word));
  const n = list.length;
  const bytes = Array.from({ length: 8 }, (_, group) => {
    const [a, b, c] = [at[group * 3]!, at[group * 3 + 1]!, at[group * 3 + 2]!];
    const value = a + n * ((n - a + b) % n) + n * n * ((n - b + c) % n);
    return [value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24];
  }).flat();
  assert.equal(bytesToHex(Uint8Array.from(bytes)), "3b094ca7218f175e91fa2402b4ae239a2fe8262792a3e718533a1a357a1e4109");
  assert.ok(words.slice(0, 24).includes(words[24]!));
});

test("addresses are read, written and told apart", () => {
  assert.equal(moneroAddressAt(fund, 0, true), real.address);
  assert.equal(moneroAddressAt(fund, real.subaddress.index, true), real.subaddress.address);
  assert.equal(readMoneroAddress(real.subaddress.address)?.kind, "subaddress");
  assert.equal(isMoneroAddress(real.address, true), true);
  assert.equal(isMoneroAddress(real.address, false), false);
  for (const wrong of [real.address.replace("44AFF", "44AFG"), real.address.slice(0, -1), "0x927FcC1d1860E22448E7031cd74D47695178eADA", "l".repeat(95)]) assert.equal(isMoneroAddress(wrong, true), false, wrong);
});

test("a view key is checked against its address, and a spend key is refused", () => {
  const watch = moneroFromPhrase(PHRASE);
  assert.throws(() => moneroFromViewKey(moneroAddressAt(watch, 0, true), real.viewKey, true), /does not belong/);
  assert.throws(() => moneroFromViewKey(moneroAddressAt(watch, 0, true), "3b094ca7218f175e91fa2402b4ae239a2fe8262792a3e718533a1a357a1e4109", true), /can move your money/);
  assert.throws(() => moneroFromViewKey(real.subaddress.address, real.viewKey, true), /main address/);
});

test("real donations to the Monero project are found, with their amounts", () => {
  const reader = moneroReader(fund, FIRST_80);
  for (const payment of real.payments) {
    const read = readMoneroTransaction(payment.pruned, payment.prunableHash)!;
    assert.equal(read.id, payment.id);
    assert.deepEqual(reader.read(read).map(({ index, amount }) => [index, String(amount)]), [[payment.index, payment.amount]]);
    assert.deepEqual(moneroReader(moneroFromPhrase(PHRASE), FIRST_80).read(read), []);
  }
});

function pay(address: string, amount: bigint, options: { claim?: bigint; unlock?: bigint } = {}): { transaction: MoneroTransaction; senderKey: string } {
  const { pruned, prunableHash, senderKey, id } = payMonero(address, amount, options);
  const transaction = readMoneroTransaction(pruned, prunableHash)!;
  assert.equal(transaction.id, id);
  return { transaction, senderKey };
}

test("the sender's key proves a payment to that address and to no other", () => {
  const mine = moneroFromPhrase(PHRASE);
  for (const index of [0, 5]) {
    const address = moneroAddressAt(mine, index, true);
    const { transaction, senderKey } = pay(address, 250_000_000_000n);
    assert.equal(moneroReader(mine, FIRST_80).read(transaction)[0]?.amount, 250_000_000_000n);
    assert.equal(provenMoneroAmount(transaction, senderKey, address), 250_000_000_000n);
    assert.equal(provenMoneroAmount(transaction, senderKey, moneroAddressAt(mine, 6, true)), 0n);
    assert.equal(provenMoneroAmount(transaction, "11".repeat(31) + "01", address), 0n);
  }
  assert.throws(() => provenMoneroAmount(pay(real.address, 1n).transaction, "not a key", real.address), /64 letters and digits/);
});

test("a sender who writes a bigger amount than they paid is not believed", () => {
  const mine = moneroFromPhrase(PHRASE);
  const address = moneroAddressAt(mine, 3, true);
  const { transaction, senderKey } = pay(address, 1n, { claim: 5_000_000_000_000n });
  assert.deepEqual(moneroReader(mine, FIRST_80).read(transaction), []);
  assert.equal(provenMoneroAmount(transaction, senderKey, address), 0n);
});

test("a form of transaction this code does not know stops the reading instead of hiding a payment", () => {
  const { pruned, prunableHash } = real.payments[0]!;
  assert.throws(() => readMoneroTransaction(`03${pruned.slice(2)}`, prunableHash), /Update Critorino/);
});

type Node = (path: string, body: { txs_hashes?: string[]; params?: { height: number } }) => unknown;
const STAMP = 1_797_900_000;

/** A node with a few blocks: the first donation in block 101, and `extra` ids waiting. */
function node(change: Partial<Record<string, Node>> = {}, waiting: string[] = []): Node {
  const [donation] = real.payments;
  return (path, body) => {
    const custom = change[path]?.(path, body);
    if (custom !== undefined) return custom;
    if (path === "/get_height") return { status: "OK", height: 104 };
    if (path === "/json_rpc") return { result: { status: "OK", block_header: { height: body.params!.height, timestamp: STAMP }, tx_hashes: body.params!.height === 101 ? [donation!.id] : [] } };
    if (path === "/get_transaction_pool_hashes") return { status: "OK", tx_hashes: waiting };
    const txs = real.payments.filter(({ id }) => body.txs_hashes!.includes(id)).map(({ id, pruned, prunableHash }) => ({ tx_hash: id, pruned_as_hex: pruned, prunable_hash: prunableHash, in_pool: waiting.includes(id), ...(waiting.includes(id) ? {} : { block_height: 101 }) }));
    return { status: "OK", txs };
  };
}

function nodes(...list: Node[]) {
  const asked: string[] = [];
  const fetcher = (async (input: unknown, init?: RequestInit) => {
    const url = new URL(String(input));
    asked.push(`${url.host}${url.pathname} ${String(init?.body)}`);
    return Response.json(list[Number(url.host.slice(1))]!(url.pathname, JSON.parse(String(init?.body))));
  }) as typeof fetch;
  return { nodes: { urls: list.map((_, index) => `https://n${index}`), fetcher }, asked };
}

const reader = moneroReader(fund, FIRST_80);

test("blocks are read from where they were left, and a payment needs a second node", async () => {
  const { nodes: both, asked } = nodes(node(), node());
  const { payments, next } = await scanMonero({ nodes: both, reader, from: 100, height: 104 });
  assert.equal(next, 104);
  assert.deepEqual(payments.map(({ index, height, at }) => [index, height, at]), [[70, 101, STAMP * 1000]]);
  assert.ok(asked.some((line) => line.startsWith("n1/get_transactions")));
  assert.ok(asked.every((line) => !line.includes(real.viewKey) && !line.includes(real.address)), "a node was told whose payment it is");
  assert.deepEqual(await scanMonero({ nodes: both, reader, from: 104, height: 104 }), { payments: [], next: 104 });
  assert.equal((await scanMonero({ nodes: both, reader, from: 100, height: 104, most: 1 })).next, 101);
});

test("a payment only one node knows is shown as waiting", async () => {
  const alone = nodes(node(), node({ "/get_transactions": () => ({ status: "OK", txs: [] }) }));
  const { payments } = await scanMonero({ nodes: alone.nodes, reader, from: 100, height: 104 });
  assert.deepEqual(payments.map(({ height }) => height), [null]);
});

test("a node that fails, changes a byte or leaves something out is passed over", async () => {
  const [donation] = real.payments;
  const altered = donation!.pruned.replace(/.{2}$/, (end) => (end === "00" ? "01" : "00"));
  for (const bad of [
    node({ "/get_transactions": () => ({ status: "OK", txs: [{ tx_hash: donation!.id, pruned_as_hex: altered, prunable_hash: donation!.prunableHash, in_pool: false, block_height: 101 }] }) }),
    node({ "/get_transactions": () => ({ status: "OK", txs: [] }) }),
    node({ "/json_rpc": () => ({ error: { message: "busy" } }) }),
  ]) {
    const { payments } = await scanMonero({ nodes: nodes(bad, node(), node()).nodes, reader, from: 100, height: 104 });
    assert.deepEqual(payments.map(({ index, height }) => [index, height]), [[70, 101]]);
  }
  await assert.rejects(() => moneroHeight(nodes(node({ "/get_height": () => ({ status: "BUSY" }) })).nodes), /could not be read/);
});

test("a payment waiting for its block is seen once", async () => {
  const id = real.payments[1]!.id;
  const { nodes: one } = nodes(node({}, [id]));
  const known = new Set<string>();
  assert.deepEqual((await waitingMonero({ nodes: one, reader, known })).map(({ index, height }) => [index, height]), [[70, null]]);
  assert.deepEqual(await waitingMonero({ nodes: one, reader, known }), []);
  assert.equal((await moneroTransaction(one, id))?.height, null);
  assert.equal((await moneroTransaction(nodes(node(), node()).nodes, id))?.height, 101);
  assert.equal(await moneroTransaction(one, "not an id"), null);
});

const HOUR = 3_600_000;

test("following a request reads only the blocks since it was made, once", async () => {
  const { nodes: both, asked } = nodes(node(), node());
  const now = STAMP * 1000 + 6 * 60_000;
  const requests = [{ index: 70, createdAt: STAMP * 1000 - 60_000 }];
  const first = await followMonero({ nodes: both, watch: fund, requests, before: null, known: new Set(), now });
  assert.deepEqual(first.payments.map(({ index, amount, height }) => [index, amount, height]), [[70, "100000000000", 101]]);
  assert.equal(first.next, 104);
  assert.ok(first.from > 80, "it went back further than the request");
  asked.length = 0;
  const second = await followMonero({ nodes: both, watch: fund, requests, before: first, known: new Set(), now });
  assert.deepEqual(second.payments, first.payments);
  assert.ok(!asked.some((line) => line.includes("get_block")), "a block was read twice");

  // In parts, as after days away, it finds the same.
  let part = await followMonero({ nodes: both, watch: fund, requests, before: null, known: new Set(), now, most: 5 });
  assert.ok(part.left > 0);
  while (part.left > 0) part = await followMonero({ nodes: both, watch: fund, requests, before: part, known: new Set(), now, most: 5 });
  assert.deepEqual([part.next, part.payments], [first.next, first.payments]);
});

test("a payment seen while waiting becomes final, and one that vanished is forgotten", async () => {
  const id = real.payments[0]!.id;
  const now = STAMP * 1000 + 60_000;
  const requests = [{ index: 70, createdAt: now - 60_000 }];
  const empty: Partial<Record<string, Node>> = { "/json_rpc": (_, body) => ({ result: { status: "OK", block_header: { height: body.params!.height, timestamp: STAMP }, tx_hashes: [] } }) };
  const waiting = await followMonero({ nodes: nodes(node(empty, [id]), node(empty, [id])).nodes, watch: fund, requests, before: null, known: new Set(), now });
  assert.deepEqual(waiting.payments.map(({ height }) => height), [null]);
  const mined = await followMonero({ nodes: nodes(node(), node()).nodes, watch: fund, requests, before: waiting, known: new Set(), now });
  assert.deepEqual(mined.payments.map(({ height }) => height), [101]);
  const gone = nodes(node({ ...empty, "/get_transactions": () => ({ status: "OK", txs: [] }) })).nodes;
  assert.equal((await followMonero({ nodes: gone, watch: fund, requests, before: waiting, known: new Set(), now: now + HOUR })).payments[0]?.height, null);
  assert.deepEqual((await followMonero({ nodes: gone, watch: fund, requests, before: waiting, known: new Set(), now: now + 25 * HOUR })).payments, []);
});

test("the starting block is before the request even when blocks came fast", () => {
  assert.ok(blockBefore(3_833_538, 0, 30 * 60_000) <= 3_833_538 - 30);
  assert.ok(blockBefore(3_833_538, 0, 24 * HOUR) <= 3_833_538 - 780);
  assert.equal(blockBefore(5, 0, 24 * HOUR), 1);
  assert.equal(isUsable({ unlock: "0" }), true);
  assert.equal(isUsable({ unlock: "5000000" }), false);
});
