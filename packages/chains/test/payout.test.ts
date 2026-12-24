import assert from "node:assert/strict";
import { test } from "node:test";

import * as btc from "@scure/btc-signer";

import { spendingKeyAt } from "../src/keys.ts";
import { checkPayout, sendPayout, type PayoutNetwork, type PayoutOptions } from "../src/payout.ts";
import { associatedTokenAddress, solanaKeyAt, TOKEN_PROGRAM } from "../src/solana.ts";
import type { SweepEntry } from "../src/types.ts";
import { approvedBy } from "./approved.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BLOCKHASH = "EkSnNWid2cvwEVnVx9aBqawnmiCNiDgp3gUdkDPTKN1N";
const network = (id: string, kind: PayoutNetwork["kind"]): PayoutNetwork => ({ id, kind, label: id, chainId: null, rpcUrls: ["https://node.test"] });

async function pay(options: Omit<PayoutOptions, "onLine">): Promise<(string | SweepEntry)[][]> {
  const seen: (string | SweepEntry)[][] = options.lines.map(() => []);
  await sendPayout({ ...options, onLine: (position, state) => void seen[position]!.push(state) });
  return seen;
}
const results = (seen: (string | SweepEntry)[][]): SweepEntry[] => seen.map((states) => {
  assert.equal(states[0], "sending", "a line left before it was written down");
  return states.at(-1) as SweepEntry;
});

const payer = spendingKeyAt(PHRASE, "BITCOIN", 0, { mainnet: false });
const people = [spendingKeyAt(PHRASE, "BITCOIN", 5, { mainnet: false }).address, spendingKeyAt(PHRASE, "BITCOIN", 6, { mainnet: false }).address];

function bitcoin(broadcast: () => Response): { fetcher: typeof fetch; sent: string[] } {
  const sent: string[] = [];
  const fetcher = (async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/utxo")) return Response.json([{ txid: "11".repeat(32), vout: 0, value: 200_000, status: { confirmed: true } }]);
    if (url.includes("fee")) return Response.json({ "1": 3, "3": 2, "6": 2, fastestFee: 3, halfHourFee: 2, hourFee: 2 });
    if (init?.method === "POST") {
      sent.push(String(init.body));
      return broadcast();
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  return { fetcher, sent };
}

test("Bitcoin pays the whole list in one transaction, each person in full", async () => {
  for (const from of [payer, approvedBy([payer], { mainnet: false })[0]!]) {
    const lines = [{ to: people[0]!, amount: 50_000n }, { to: people[1]!, amount: 40_000n }];
    const { fetcher, sent } = bitcoin(() => new Response("22".repeat(32)));
    const options = { network: network("BITCOIN", "BITCOIN"), from, token: null, asset: "BTC", decimals: 8, mainnet: false, lines, fetcher };
    const check = await checkPayout({ ...options, onLine: () => {} });
    assert.deepEqual(check.problems, [null, null]);
    assert.equal(sent.length, 0);
    const done = results(await pay(options));
    assert.equal(done[0]?.reason, undefined);
    assert.deepEqual(done.map(({ status, amountAtomic }) => [status, amountAtomic]), [["sent", "50000"], ["sent", "40000"]]);
    assert.equal(sent.length, 1);
    const tx = btc.Transaction.fromRaw(Uint8Array.from(Buffer.from(sent[0]!, "hex")));
    const paid = Array.from({ length: tx.outputsLength }, (_, index) => tx.getOutput(index).amount);
    assert.deepEqual(paid, [50_000n, 40_000n, 200_000n - 90_000n - check.fee!]);
  }
});

test("a Bitcoin broadcast with no answer leaves every line in doubt, with where to look", async () => {
  const { fetcher } = bitcoin(() => { throw new TypeError("connection reset"); });
  const done = results(await pay({ network: network("BITCOIN", "BITCOIN"), from: payer, token: null, asset: "BTC", decimals: 8, mainnet: false, lines: [{ to: people[0]!, amount: 50_000n }, { to: people[1]!, amount: 40_000n }], fetcher }));
  assert.ok(done.every(({ status, unsure, txHash }) => status === "failed" && unsure && txHash?.length === 64));
});

const owner = solanaKeyAt(PHRASE, 1);
const [ana, luis] = [solanaKeyAt(PHRASE, 8).address, solanaKeyAt(PHRASE, 9).address];

function solana(accounts: number[], answers: Record<string, (params: unknown[]) => unknown> = {}): { fetcher: typeof fetch; sent: string[] } {
  const sent: string[] = [];
  const all: Record<string, (params: unknown[]) => unknown> = {
    getLatestBlockhash: () => ({ value: { blockhash: BLOCKHASH } }),
    getBalance: () => ({ value: 1_000_000_000 }),
    getFeeForMessage: () => ({ value: 5_000 }),
    getTokenAccountsByOwner: () => ({ value: accounts.map((amount) => ({ pubkey: associatedTokenAddress(owner.address, USDC), account: { owner: TOKEN_PROGRAM, data: { parsed: { info: { tokenAmount: { amount: String(amount) } } } } } })) }),
    simulateTransaction: () => ({ value: { err: null } }),
    sendTransaction: (params) => { sent.push(String(params[0])); return "5".repeat(87); },
    getSignatureStatuses: () => ({ value: [{ err: null, confirmationStatus: "confirmed" }] }),
    ...answers,
  };
  const fetcher = (async (_url: unknown, init?: RequestInit) => {
    const { id, method, params } = JSON.parse(String(init?.body)) as { id: number; method: string; params: unknown[] };
    return Response.json({ jsonrpc: "2.0", id, result: all[method]!(params) });
  }) as typeof fetch;
  return { fetcher, sent };
}

const onSolana = (fetcher: typeof fetch) => ({ network: network("SOLANA", "SOLANA"), from: owner, token: USDC, asset: "USDC", decimals: 6, mainnet: true, lines: [{ to: ana, amount: 30_000_000n }, { to: luis, amount: 12_500_000n }], fetcher });

test("Solana pays one person per transaction, out of one token account", async () => {
  const { fetcher, sent } = solana([20_000_000, 45_000_000]);
  const done = results(await pay(onSolana(fetcher)));
  assert.deepEqual(done.map(({ status, amountAtomic }) => [status, amountAtomic]), [["sent", "30000000"], ["sent", "12500000"]]);
  assert.equal(sent.length, 2);
});

test("an amount no single Solana token account holds is refused before anything is sent", async () => {
  const { fetcher, sent } = solana([20_000_000, 20_000_000]);
  const { problems } = await checkPayout({ ...onSolana(fetcher), onLine: () => {} });
  assert.match(problems[0]!, /spread over several token accounts/);
  assert.equal(problems[1], null);
  assert.equal(results(await pay(onSolana(fetcher)))[0]?.status, "failed");
  assert.equal(sent.length, 1);
});

const tronPayer = spendingKeyAt(PHRASE, "TRON", 1);
const tronPeople = [spendingKeyAt(PHRASE, "TRON", 5).address, spendingKeyAt(PHRASE, "TRON", 6).address];
const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

function tron(trx: number, energyLeft = 0): typeof fetch {
  const answers: Record<string, unknown> = {
    "/wallet/getaccount": { address: "x", balance: trx },
    "/wallet/getaccountresource": { freeNetLimit: 600, freeNetUsed: 600, EnergyLimit: energyLeft },
    "/wallet/getchainparameters": { chainParameter: [{ key: "getEnergyFee", value: 100 }, { key: "getTransactionFee", value: 1000 }, { key: "getCreateNewAccountFeeInSystemContract", value: 1_000_000 }, { key: "getCreateAccountFee", value: 100_000 }] },
  };
  return (async (input: unknown, init?: RequestInit) => {
    const { pathname } = new URL(String(input));
    const body = JSON.parse(String(init?.body)) as { function_selector?: string };
    if (pathname === "/wallet/triggerconstantcontract") {
      return Response.json(body.function_selector === "balanceOf(address)"
        ? { result: { result: true }, constant_result: [(100_000_000).toString(16).padStart(64, "0")] }
        : { result: { result: true }, energy_used: 65_000, transaction: { ret: [{}] } });
    }
    return answers[pathname] ? Response.json(answers[pathname]) : new Response("not found", { status: 404 });
  }) as typeof fetch;
}

test("TRON adds up what the whole list costs, and says so when the address cannot pay it", async () => {
  const options = (fetcher: typeof fetch): PayoutOptions => ({ network: network("TRON", "TRON"), from: tronPayer, token: USDT, asset: "USDT", decimals: 6, mainnet: true, lines: tronPeople.map((to) => ({ to, amount: 5_000_000n })), onLine: () => {}, fetcher });
  const each = 65_000n * 100n + 350n * 1000n;
  const rich = await checkPayout(options(tron(20_000_000)));
  assert.deepEqual(rich, { problems: [null, null], fee: each * 2n, gasPrice: null });
  // Enough for one line and not for both.
  const short = await checkPayout(options(tron(Number(each) + 1)));
  assert.match(short.problems[0]!, /needs more of the network's own coin/);
  const none = await checkPayout(options(tron(0)));
  assert.match(none.problems[0]!, /TRX more for the network fee/);
  const staked = await checkPayout(options(tron(20_000_000, 130_000)));
  assert.equal(staked.fee, 700_000n);
});
