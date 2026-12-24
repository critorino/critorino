import assert from "node:assert/strict";
import { test } from "node:test";

import * as btc from "@scure/btc-signer";
import { SigningKey, getBytes } from "ethers";

import { approvedBy } from "./approved.ts";
import { BitcoinError, DUST_LIMIT, esploraClient, fetchFeeRate, planSpend, signPlan, sweepBitcoin, type Utxo } from "../src/bitcoin.ts";
import { importedBitcoinKey, spendingKeyAt } from "../src/keys.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const A = spendingKeyAt(PHRASE, "BITCOIN", 0, { mainnet: false });
const B = spendingKeyAt(PHRASE, "BITCOIN", 1, { mainnet: false });
const DESTINATION = spendingKeyAt(PHRASE, "BITCOIN", 9, { mainnet: false }).address;
const TXID = (n: number): string => n.toString(16).padStart(64, "0");
const utxo = (address: string, value: bigint, n: number, confirmed = true): Utxo => ({ txid: TXID(n), vout: 0, value, confirmed, address });

test("sweeping everything sends one output and takes the fee out of it", () => {
  const plan = planSpend({ utxos: [utxo(A.address, 50_000n, 1), utxo(B.address, 30_000n, 2)], destination: DESTINATION, amountSats: null, feeRate: 2 });
  assert.equal(plan.changeSats, 0n);
  assert.equal(plan.sendSats + plan.feeSats, 80_000n);
  assert.equal(plan.feeSats, BigInt(Math.ceil((11 + 2 * 68 + 31) * 2)));
});

test("a partial send returns change to the first input's address", () => {
  const plan = planSpend({ utxos: [utxo(A.address, 50_000n, 1), utxo(B.address, 30_000n, 2)], destination: DESTINATION, amountSats: 20_000n, feeRate: 2 });
  assert.deepEqual(plan.inputs.map((input) => input.address), [A.address]);
  assert.equal(plan.changeAddress, A.address);
  assert.equal(plan.sendSats + plan.changeSats + plan.feeSats, 50_000n);
});

test("change at or under the dust limit goes to the fee instead of an unspendable output", () => {
  const fee = BigInt(Math.ceil((11 + 68 + 2 * 31) * 1));
  const plan = planSpend({ utxos: [utxo(A.address, 10_000n + fee + DUST_LIMIT, 1)], destination: DESTINATION, amountSats: 10_000n, feeRate: 1 });
  assert.equal(plan.changeSats, 0n);
  assert.equal(plan.changeAddress, null);
  assert.equal(plan.feeSats, fee + DUST_LIMIT);
});

test("insufficient funds and absurd fee rates are refused", () => {
  assert.throws(() => planSpend({ utxos: [utxo(A.address, 1_000n, 1)], destination: DESTINATION, amountSats: 900n, feeRate: 2 }), /Not enough funds/);
  assert.throws(() => planSpend({ utxos: [utxo(A.address, 1_000_000n, 1)], destination: DESTINATION, amountSats: null, feeRate: 5000 }), /safety limit/);
  assert.throws(() => planSpend({ utxos: [utxo(A.address, 1_000_000n, 1)], destination: DESTINATION, amountSats: null, feeRate: 0 }), BitcoinError);
});

test("a signed transaction pays exactly the planned outputs", () => {
  const plan = planSpend({ utxos: [utxo(A.address, 50_000n, 1), utxo(B.address, 30_000n, 2)], destination: DESTINATION, amountSats: 60_000n, feeRate: 2 });
  const signed = signPlan(plan, [A, B], false);
  const tx = btc.Transaction.fromRaw(Uint8Array.from(Buffer.from(signed.hex, "hex")));
  const outputs = Array.from({ length: tx.outputsLength }, (_, index) => tx.getOutput(index));
  assert.equal(outputs[0]?.amount, 60_000n);
  const destinationKey = getBytes(new SigningKey(spendingKeyAt(PHRASE, "BITCOIN", 9, { mainnet: false }).privateKey).compressedPublicKey);
  assert.deepEqual(outputs[0]?.script, btc.p2wpkh(destinationKey, btc.TEST_NETWORK).script);
  assert.equal(signed.txid.length, 64);
  assert.ok(signed.effectiveFeeRate >= 1.9);
});

test("the fee reaches the rate asked for with every kind of address", () => {
  const receivers = ["tb1qw508d6qejxtdg4y5r3zarvary0c5xw7kxpjzsx", "tb1qrp33g0q5c5txsp9arysrx4k6zdkfs4nce4xj0gdcccefvpysxf3q0sl5k7", "tb1p0xlxvlhemja6c4dqv22uapctqupfhlxm9h8z3k2e72q4k9hcz7vq47zagq", "mipcBbFg9gMiCh81Kj8tqqdgoZub1ZJRfn", "2MzQwSSnBHWHqSAqtTVQ6v47XtaisrJa1Vc"];
  for (const destination of receivers) for (const amountSats of [null, 20_000n]) {
    const plan = planSpend({ utxos: [utxo(A.address, 50_000n, 1)], destination, amountSats, feeRate: 1 });
    const { effectiveFeeRate, vsize } = signPlan(plan, [A], false);
    assert.ok(effectiveFeeRate >= 1, `${destination}: ${plan.feeSats} sats for ${vsize} vbytes`);
    assert.ok(effectiveFeeRate < 1.03, `${destination} pays too much: ${effectiveFeeRate}`);
  }
});

test("signing refuses an input with no matching key", () => {
  const plan = planSpend({ utxos: [utxo(B.address, 50_000n, 1)], destination: DESTINATION, amountSats: null, feeRate: 2 });
  assert.throws(() => signPlan(plan, [A], false), /No key was given/);
});

test("signing refuses a destination from the other network", () => {
  const plan = planSpend({ utxos: [utxo(A.address, 50_000n, 1)], destination: "bc1qcr8te4kr609gcawutmrza0j4xv80jy8z306fyu", amountSats: null, feeRate: 2 });
  assert.throws(() => signPlan(plan, [A], false), /not a valid Bitcoin address/);
});

test("an imported WIF key sweeps through the same path as derived keys", () => {
  const wif = btc.WIF(btc.TEST_NETWORK).encode(Uint8Array.from(Buffer.from(A.privateKey.slice(2), "hex")));
  const imported = importedBitcoinKey(wif, false);
  assert.equal(imported.address, A.address);
  const plan = planSpend({ utxos: [utxo(A.address, 50_000n, 1)], destination: DESTINATION, amountSats: null, feeRate: 2 });
  assert.equal(signPlan(plan, [imported], false).txid, signPlan(plan, [A], false).txid);
});

function fakeFetch(routes: Record<string, unknown>): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    const match = Object.keys(routes).find((prefix) => url.startsWith(prefix));
    if (match === undefined) return new Response("not found", { status: 404 });
    const value = routes[match];
    return value instanceof Response ? value.clone() : new Response(JSON.stringify(value), { status: 200 });
  }) as typeof fetch;
}

test("an unreadable fee source yields no rate rather than an invented one", async () => {
  const client = esploraClient(["https://down"], fakeFetch({ "https://down": new Response("no", { status: 503 }) }));
  assert.equal(await fetchFeeRate(client), null);
});

test("a sweep without a readable fee asks for one instead of guessing", async () => {
  const client = esploraClient(["https://down"], fakeFetch({ "https://down": new Response("no", { status: 503 }) }));
  await assert.rejects(() => sweepBitcoin({ client, keys: [A], destination: DESTINATION, mainnet: false }), /Enter one in sat\/vB/);
});

test("a dry run with only unconfirmed outputs explains why nothing can move", async () => {
  const client = esploraClient(["https://e"], fakeFetch({
    "https://e/api/v1/fees": { halfHourFee: 3 },
    [`https://e/api/address/${A.address}/utxo`]: [{ txid: TXID(1), vout: 0, value: 10_000, status: { confirmed: false } }],
  }));
  await assert.rejects(() => sweepBitcoin({ client, keys: [A], destination: DESTINATION, mainnet: false }), /unconfirmed/);
});

test("a dry run plans and signs but does not broadcast", async () => {
  let posted = false;
  const base = fakeFetch({
    "https://e/api/v1/fees": { halfHourFee: 3 },
    [`https://e/api/address/${A.address}/utxo`]: [{ txid: TXID(1), vout: 0, value: 40_000, status: { confirmed: true } }],
  });
  const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
    if (init?.method === "POST") posted = true;
    return base(input, init);
  }) as typeof fetch;
  const result = await sweepBitcoin({ client: esploraClient(["https://e"], fetcher), keys: [A], destination: DESTINATION, mainnet: false });
  assert.equal(result.broadcast, false);
  assert.equal(result.plan.feeRate, 3);
  assert.equal(posted, false);
});

test("the phone's approval broadcasts the same transaction as the key itself", async () => {
  const [byKey, byPhone] = await Promise.all([[A], approvedBy([A], { mainnet: false, token: DESTINATION })].map(async (keys) => {
    let posted = "";
    const base = fakeFetch({
      "https://e/api/v1/fees": { halfHourFee: 3 },
      [`https://e/api/address/${A.address}/utxo`]: [{ txid: TXID(1), vout: 0, value: 40_000, status: { confirmed: true } }],
    });
    const fetcher = (async (input: string | URL | Request, init?: RequestInit) => {
      if (init?.method !== "POST") return base(input, init);
      posted = String(init.body);
      return new Response(TXID(9));
    }) as typeof fetch;
    const result = await sweepBitcoin({ client: esploraClient(["https://e"], fetcher), keys, destination: DESTINATION, mainnet: false, amountSats: 20_000n, dryRun: false });
    assert.equal(result.broadcast, true);
    return posted;
  }));
  assert.ok(byKey && byKey.length > 200);
  assert.equal(byPhone, byKey);
});
