import assert from "node:assert/strict";
import { test } from "node:test";

import { fetchHistory } from "../src/history.ts";
import { tronToHex } from "../src/keys.ts";
import type { Fetch, NetworkConfig } from "../src/types.ts";

const EVM_ADDRESS = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const BTC_ADDRESS = "tb1qours";
const TRON_ADDRESS = "TNPeeaaFB7K9cmo4uQpcU32zGK8G1NYqeL";

const USDC = "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48";
const USDT_TRON = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
const NETWORKS: Record<string, NetworkConfig> = {
  ETHEREUM: { id: "ETHEREUM", kind: "EVM", label: "Ethereum", historyApi: "https://scout", nativeAssets: ["ETH"], assets: ["ETH", "USDC"], tokens: { USDC }, explorer: { tx: "https://etherscan/tx/{t}" } },
  BASE: { id: "BASE", kind: "EVM", label: "Base", historyApi: "https://scout", nativeAssets: ["ETH"], assets: ["USDC"], tokens: { USDC } },
  BNB: { id: "BNB", kind: "EVM", label: "BNB Smart Chain", historyApi: "https://scout", nativeAssets: ["BNB"], tokens: { USDC }, tokenDecimals: { USDC: 18 } },
  BITCOIN: { id: "BITCOIN", kind: "BITCOIN", label: "Bitcoin", rpcUrls: ["https://mempool"] },
  TRON: { id: "TRON", kind: "TRON", label: "TRON", rpcUrls: ["https://grid"], tokens: { USDT: USDT_TRON } },
};
const read = (options: Omit<Parameters<typeof fetchHistory>[0], "networks">) => fetchHistory({ networks: NETWORKS, wait: () => Promise.resolve(), ...options });
const SCOUT = `https://scout/api/v2/addresses/${EVM_ADDRESS}`;
const transfer = (over: Record<string, unknown> = {}) => ({ transaction_hash: "0xt", total: { value: "50000000", decimals: "6" }, token: { address_hash: USDC, symbol: "USDC" }, to: { hash: EVM_ADDRESS }, from: { hash: "0xpayer" }, timestamp: "2026-01-01T00:00:00Z", ...over });

function fakeFetch(routes: Record<string, unknown>): Fetch {
  return async (url) => {
    const path = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    if (!path) return new Response("not found", { status: 404 });
    const body = routes[path];
    if (body instanceof Response) return body;
    return new Response(JSON.stringify(body), { status: 200 });
  };
}

const one = (networkId: string, address: string) => new Map([[networkId, [{ index: 0, address }]]]);

test("EVM amounts are kept as exact atomic strings", async () => {
  const fetcher = fakeFetch({
    "https://scout/api/v2/addresses/0x927FcC1d1860E22448E7031cd74D47695178eADA/token-transfers": {
      items: [transfer({ total: { value: "123456789012345678901", decimals: "6" } })],
    },
    "https://scout/api/v2/addresses/0x927FcC1d1860E22448E7031cd74D47695178eADA/transactions": { items: [] },
  });
  const { rows, failures } = await read({ targets: one("ETHEREUM", EVM_ADDRESS), fetcher });
  assert.deepEqual(failures, []);
  assert.equal(rows[0]?.atomic, "123456789012345678901");
  assert.equal(rows[0]?.direction, "in");
  assert.equal(rows[0]?.explorerUrl, "https://etherscan/tx/0xt");
});

test("a token is known by its contract: one that only shares the name is not a payment", async () => {
  const fake = { address_hash: "0x14196F08a4Fa0B66B7331bC40dd6bCd8A1dEeA9F", symbol: "USDC" };
  const fetcher = fakeFetch({
    [`${SCOUT}/token-transfers`]: { items: [
      transfer({ transaction_hash: "0xfake", token: fake }),
      transfer({ transaction_hash: "0xrenamed", token: { address_hash: USDC.toLowerCase(), symbol: "USDC0" } }),
      transfer({ transaction_hash: "0xold", token: { address: USDC, symbol: "USDC" } }),
      transfer({ transaction_hash: "0xnothing", total: { value: "0", decimals: "6" } }),
    ] },
    [SCOUT]: { items: [] },
  });
  const { rows } = await read({ targets: one("ETHEREUM", EVM_ADDRESS), fetcher });
  assert.deepEqual(rows.map((row) => [row.txid, row.asset]).sort(), [["0xold", "USDC"], ["0xrenamed", "USDC"]]);
});

test("the decimals are ours, whatever the explorer says", async () => {
  const fetcher = fakeFetch({ [`${SCOUT}/token-transfers`]: { items: [transfer({ total: { value: "1", decimals: "0" } })] }, [SCOUT]: { items: [] } });
  assert.equal((await read({ targets: one("BNB", EVM_ADDRESS), fetcher })).rows[0]?.decimals, 18);
});

test("coins sent through a contract are read where the coin can be asked for, once, and never hold back the rest", async () => {
  const inner = (transaction_hash: string, over = {}) => ({ transaction_hash, value: "7", success: true, to: { hash: EVM_ADDRESS }, from: { hash: "0xwallet" }, timestamp: "2026-01-01T00:00:00Z", ...over });
  const routes = {
    [`${SCOUT}/token-transfers`]: { items: [transfer()] },
    [`${SCOUT}/transactions`]: { items: [{ hash: "0xboth", value: "5", status: "ok", to: { hash: EVM_ADDRESS }, timestamp: "2026-01-01T00:00:00Z" }] },
    [`${SCOUT}/internal-transactions`]: { items: [inner("0xsafe"), inner("0xboth"), inner("0xreverted", { success: false })] } as unknown,
  };
  const found = async (network: string) => (await read({ targets: one(network, EVM_ADDRESS), fetcher: fakeFetch(routes) }));
  assert.deepEqual((await found("ETHEREUM")).rows.map((row) => row.txid).sort(), ["0xboth", "0xsafe", "0xt"]);
  assert.deepEqual((await found("BASE")).rows.map((row) => row.txid).sort(), ["0xboth", "0xt"]);
  routes[`${SCOUT}/internal-transactions`] = new Response("slow", { status: 500 });
  const without = await found("ETHEREUM");
  assert.deepEqual([without.rows.length, without.failures], [2, []]);
});

test("one address that cannot be read does not hide the others, and a stumble is tried again", async () => {
  const other = "0x0000000000000000000000000000000000000001";
  let stumbles = 1;
  const fetcher: Fetch = async (url) => {
    if (url.includes(other)) return new Response("no", { status: 500 });
    if (url.endsWith("/token-transfers") && stumbles-- > 0) return new Response("slow down", { status: 429 });
    return Response.json({ items: url.endsWith("/token-transfers") ? [transfer()] : [] });
  };
  const targets = new Map([["BASE", [{ index: 0, address: other }, { index: 1, address: EVM_ADDRESS }]]]);
  const { rows, failures } = await read({ targets, fetcher });
  assert.equal(rows.length, 1);
  assert.match(failures[0] ?? "", /^BASE: 1 of 2 addresses could not be read: Blockscout returned 500/);
});

test("a network that keeps failing is left alone", async () => {
  let asked = 0;
  const fetcher: Fetch = async () => { asked += 1; return new Response("no", { status: 500 }); };
  const targets = new Map([["TRON", Array.from({ length: 50 }, (_, index) => ({ index, address: TRON_ADDRESS }))]]);
  const { failures } = await read({ targets, fetcher });
  assert.ok(asked <= 14, `asked ${asked} times`);
  assert.equal(failures.length, 1);
});

test("everything that was found is handed over, however many addresses there are", async () => {
  const targets = new Map([["BASE", Array.from({ length: 60 }, (_, index) => ({ index, address: `0x${String(index).padStart(40, "0")}` }))]]);
  const fetcher: Fetch = async (url) => {
    const [, address = ""] = /addresses\/([^/]+)/.exec(url) ?? [];
    return Response.json({ items: url.endsWith("/token-transfers") ? [transfer({ transaction_hash: `0x${address}`, to: { hash: address } })] : [] });
  };
  assert.equal((await read({ targets, fetcher })).rows.length, 60);
});

test("a failed EVM transaction is left out instead of reading as unconfirmed forever", async () => {
  const fetcher = fakeFetch({
    "https://scout/api/v2/addresses/0x927FcC1d1860E22448E7031cd74D47695178eADA/token-transfers": { items: [] },
    "https://scout/api/v2/addresses/0x927FcC1d1860E22448E7031cd74D47695178eADA/transactions": {
      items: [
        { hash: "0xfailed", value: "1000", status: "error", to: { hash: EVM_ADDRESS }, timestamp: "2026-01-01T00:00:00Z" },
        { hash: "0xpending", value: "2000", status: null, to: { hash: EVM_ADDRESS }, timestamp: "2026-01-01T00:00:00Z" },
        { hash: "0xok", value: "3000", status: "ok", to: { hash: EVM_ADDRESS }, timestamp: "2026-01-01T00:00:00Z" },
      ],
    },
  });
  const { rows } = await read({ targets: one("ETHEREUM", EVM_ADDRESS), fetcher });
  assert.deepEqual(rows.map((row) => [row.txid, row.confirmed]).sort(), [["0xok", true], ["0xpending", false]]);
});

test("an address Blockscout has never seen is an empty history, not a failure", async () => {
  const { rows, failures } = await read({ targets: one("ETHEREUM", EVM_ADDRESS), fetcher: fakeFetch({}) });
  assert.deepEqual(rows, []);
  assert.deepEqual(failures, []);
});

test("a Bitcoin transaction reports the net movement in satoshis", async () => {
  const fetcher = fakeFetch({
    "https://mempool/api/address/tb1qours/txs": [{
      txid: "btc1",
      vin: [{ prevout: { scriptpubkey_address: BTC_ADDRESS, value: 100000 } }],
      vout: [{ scriptpubkey_address: "tb1qother", value: 60000 }, { scriptpubkey_address: BTC_ADDRESS, value: 39000 }],
      status: { confirmed: true, block_time: 1_700_000_000 },
    }],
  });
  const { rows } = await read({ targets: one("BITCOIN", BTC_ADDRESS), fetcher });
  assert.equal(rows[0]?.direction, "out");
  assert.equal(rows[0]?.atomic, "61000");
  assert.equal(rows[0]?.timestamp, 1_700_000_000_000);
});

test("an unconfirmed Bitcoin transaction has no invented timestamp", async () => {
  const fetcher = fakeFetch({
    "https://mempool/api/address/tb1qours/txs": [{
      txid: "btc2", vin: [], vout: [{ scriptpubkey_address: BTC_ADDRESS, value: 5000 }], status: { confirmed: false },
    }],
  });
  const { rows } = await read({ targets: one("BITCOIN", BTC_ADDRESS), fetcher });
  assert.equal(rows[0]?.confirmed, false);
  assert.equal(rows[0]?.timestamp, null);
});

test("a TRON request that fails is reported, not shown as an empty history", async () => {
  const fetcher = fakeFetch({ "https://grid": new Response("rate limited", { status: 429 }) });
  const { rows, failures } = await read({ targets: one("TRON", TRON_ADDRESS), fetcher });
  assert.deepEqual(rows, []);
  assert.match(failures[0] ?? "", /TRON: TronGrid returned 429/);
});

test("TRON token and native transfers are read, and failed native transfers skipped", async () => {
  const ourHex = tronToHex(TRON_ADDRESS);
  const asked: string[] = [];
  const fetcher = fakeFetch({
    [`https://grid/v1/accounts/${TRON_ADDRESS}/transactions/trc20`]: {
      data: [{ transaction_id: "trc1", value: "25000000", to: TRON_ADDRESS, from: "TPayer", token_info: { symbol: "USDT", decimals: 6, address: USDT_TRON }, block_timestamp: 5 },
        { transaction_id: "fake", value: "25000000", to: TRON_ADDRESS, from: "TPayer", token_info: { symbol: "USDT", decimals: 6, address: "TXLAQ63Xg1NAzckPwKHvzw7CSEmLMEqcdj" }, block_timestamp: 9 }],
    },
    [`https://grid/v1/accounts/${TRON_ADDRESS}/transactions`]: {
      data: [
        { txID: "trx1", block_timestamp: 6, ret: [{ contractRet: "SUCCESS" }], raw_data: { contract: [{ type: "TransferContract", parameter: { value: { amount: 1500000, to_address: ourHex } } }] } },
        { txID: "trx2", block_timestamp: 7, ret: [{ contractRet: "REVERT" }], raw_data: { contract: [{ type: "TransferContract", parameter: { value: { amount: 9, to_address: ourHex } } }] } },
      ],
    },
  });
  const { rows, failures } = await read({ targets: one("TRON", TRON_ADDRESS), fetcher: (url, init) => { asked.push(url); return fetcher(url, init); } });
  assert.deepEqual(failures, []);
  assert.ok(asked.some((url) => url.includes(`contract_address=${USDT_TRON}`)), "asked by contract");
  assert.deepEqual(rows.map((row) => [row.txid, row.asset, row.atomic, row.direction]), [["trx1", "TRX", "1500000", "in"], ["trc1", "USDT", "25000000", "in"]]);
});

test("one failing network does not hide the others", async () => {
  const fetcher = fakeFetch({
    "https://grid": new Response("down", { status: 503 }),
    "https://mempool/api/address/tb1qours/txs": [],
  });
  const targets = new Map([["TRON", [{ index: 0, address: TRON_ADDRESS }]], ["BITCOIN", [{ index: 0, address: BTC_ADDRESS }]]]);
  const { failures } = await read({ targets, fetcher });
  assert.equal(failures.length, 1);
});

test("a malformed TRON address is an error, not a silent mismatch", () => {
  assert.throws(() => tronToHex("T0OIl"), /not a TRON address/);
});
