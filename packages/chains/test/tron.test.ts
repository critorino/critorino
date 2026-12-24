import assert from "node:assert/strict";
import { test } from "node:test";

import { SigningKey, getBytes, hexlify, recoverAddress, sha256 } from "ethers";

import { spendingKeyAt, tronAddressFromEvm, tronToHex } from "../src/keys.ts";
import { approvedBy } from "./approved.ts";
import { decodeTronMessage, fundAndActivate, signTronTransaction, sweepTron, verifyTronTransaction, type TronClient, type TronTransaction } from "../src/tron.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const FROM = spendingKeyAt(PHRASE, "TRON", 1);
const FEE = spendingKeyAt(PHRASE, "TRON", 0);
const TO = "TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH";
const ATTACKER = spendingKeyAt(PHRASE, "TRON", 7).address;
const USDT = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

function varint(value: bigint): number[] {
  const out: number[] = [];
  let rest = value;
  do {
    let byte = Number(rest & 0x7fn);
    rest >>= 7n;
    if (rest > 0n) byte |= 0x80;
    out.push(byte);
  } while (rest > 0n);
  return out;
}

function field(number: number, value: bigint | Uint8Array | string): number[] {
  if (typeof value === "bigint") return [...varint(BigInt(number << 3)), ...varint(value)];
  const bytes = typeof value === "string" ? new TextEncoder().encode(value) : value;
  return [...varint(BigInt((number << 3) | 2)), ...varint(BigInt(bytes.length)), ...bytes];
}

const hex = (address: string): Uint8Array => getBytes(`0x${tronToHex(address)}`);
const bytes = (parts: number[][]): Uint8Array => Uint8Array.from(parts.flat());

function transaction(options: { type?: "transfer" | "trigger"; to?: string; amount?: bigint; contract?: string; owner?: string; feeLimit?: bigint; callValue?: bigint; contracts?: number }): TronTransaction {
  const { type = "transfer", to = TO, amount = 5_000_000n, contract = USDT, owner = FROM.address, feeLimit = 40_000_000n, callValue, contracts = 1 } = options;
  const body = type === "transfer"
    ? bytes([field(1, hex(owner)), field(2, hex(to)), field(3, amount)])
    : bytes([
      field(1, hex(owner)),
      field(2, hex(contract)),
      ...(callValue === undefined ? [] : [field(3, callValue)]),
      field(4, getBytes(`0xa9059cbb${tronToHex(to).slice(2).padStart(64, "0")}${amount.toString(16).padStart(64, "0")}`)),
    ]);
  const typeUrl = `type.googleapis.com/protocol.${type === "transfer" ? "TransferContract" : "TriggerSmartContract"}`;
  const contractMessage = bytes([field(1, type === "transfer" ? 1n : 31n), field(2, bytes([field(1, typeUrl), field(2, body)]))]);
  const raw = bytes([
    field(1, Uint8Array.from([0xab, 0xcd])),
    field(8, 1_700_000_000_000n),
    ...Array.from({ length: contracts }, () => field(11, contractMessage)),
    ...(type === "trigger" ? [field(18, feeLimit)] : []),
  ]);
  return { txID: sha256(raw).slice(2), raw_data: {}, raw_data_hex: hexlify(raw).slice(2) };
}

test("a correct native transfer passes verification", () => {
  verifyTronTransaction(transaction({}), { from: FROM.address, to: TO, amount: 5_000_000n });
});

test("a correct token transfer passes verification", () => {
  verifyTronTransaction(transaction({ type: "trigger" }), { from: FROM.address, to: TO, amount: 5_000_000n, contract: USDT });
});

test("a node that swaps the recipient is refused", () => {
  assert.throws(() => verifyTronTransaction(transaction({ to: ATTACKER }), { from: FROM.address, to: TO, amount: 5_000_000n }), /different recipient/);
  assert.throws(() => verifyTronTransaction(transaction({ type: "trigger", to: ATTACKER }), { from: FROM.address, to: TO, amount: 5_000_000n, contract: USDT }), /recipient or amount/);
});

test("a node that changes the amount, owner or token is refused", () => {
  assert.throws(() => verifyTronTransaction(transaction({ amount: 6_000_000n }), { from: FROM.address, to: TO, amount: 5_000_000n }), /amount differs/);
  assert.throws(() => verifyTronTransaction(transaction({ owner: FEE.address }), { from: FROM.address, to: TO, amount: 5_000_000n }), /different address/);
  assert.throws(() => verifyTronTransaction(transaction({ type: "trigger", contract: FEE.address }), { from: FROM.address, to: TO, amount: 5_000_000n, contract: USDT }), /different token/);
});

test("a token transfer that also sends TRX or raises the fee limit is refused", () => {
  assert.throws(() => verifyTronTransaction(transaction({ type: "trigger", callValue: 1n }), { from: FROM.address, to: TO, amount: 5_000_000n, contract: USDT }), /also send TRX/);
  assert.throws(() => verifyTronTransaction(transaction({ type: "trigger", feeLimit: 900_000_000n }), { from: FROM.address, to: TO, amount: 5_000_000n, contract: USDT }), /fee limit/);
});

test("a transaction id that does not hash its contents is refused", () => {
  const tx = { ...transaction({}), txID: "00".repeat(32) };
  assert.throws(() => verifyTronTransaction(tx, { from: FROM.address, to: TO, amount: 5_000_000n }), /does not match/);
});

test("a second hidden contract is refused", () => {
  assert.throws(() => verifyTronTransaction(transaction({ contracts: 2 }), { from: FROM.address, to: TO, amount: 5_000_000n }), /exactly one contract/);
});

test("signatures recover to the spending address", () => {
  const tx = signTronTransaction(transaction({}), FROM.privateKey);
  const packed = tx.signature?.[0] ?? "";
  assert.equal(packed.length, 130);
  const recovered = recoverAddress(`0x${tx.txID}`, { r: `0x${packed.slice(0, 64)}`, s: `0x${packed.slice(64, 128)}`, v: 27 + Number.parseInt(packed.slice(128), 16) });
  assert.equal(tronAddressFromEvm(recovered), FROM.address);
  assert.ok(new SigningKey(FROM.privateKey));
});

test("hex-encoded rejection messages are decoded", () => {
  assert.equal(decodeTronMessage("62616c616e6365206973206e6f742073756666696369656e74"), "balance is not sufficient");
  assert.equal(decodeTronMessage("plain words"), "plain words");
});

function fakeClient(handlers: Record<string, (body: Record<string, unknown>) => Record<string, unknown>>): TronClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    async post(path, body) {
      calls.push(path);
      const handler = handlers[path];
      if (!handler) throw new Error(`unexpected ${path}`);
      return handler(body as Record<string, unknown>);
    },
  };
}

test("a sweep isolates each address and reports unactivated ones instead of failing", async () => {
  const other = spendingKeyAt(PHRASE, "TRON", 2);
  const client = fakeClient({
    "/wallet/getaccount": (body) => (body["address"] === tronToHex(FROM.address) ? { address: "x", balance: 3_000_000 } : {}),
    "/wallet/getaccountresource": () => ({ freeNetLimit: 600, freeNetUsed: 0 }),
  });
  const results = await sweepTron({ client, keys: [FROM, other], destination: TO, reserveSun: 1_000_000n });
  assert.deepEqual(results.map((entry) => [entry.status, entry.amountAtomic ?? null]), [["simulated", "3000000"], ["skipped", "0"]]);
  assert.equal(results[1]?.needsActivation, true);
});

test("a sweep keeps the reserve when free bandwidth is spent", async () => {
  const client = fakeClient({
    "/wallet/getaccount": () => ({ address: "x", balance: 3_000_000 }),
    "/wallet/getaccountresource": () => ({ freeNetLimit: 600, freeNetUsed: 500 }),
  });
  const [entry] = await sweepTron({ client, keys: [FROM], destination: TO, reserveSun: 1_000_000n });
  assert.equal(entry?.amountAtomic, "2000000");
});

test("a real sweep signs only what was verified, and a tampered build fails that address alone", async () => {
  let broadcasts = 0;
  const client = fakeClient({
    "/wallet/getaccount": () => ({ address: "x", balance: 5_000_000 }),
    "/wallet/createtransaction": () => transaction({ to: ATTACKER }) as unknown as Record<string, unknown>,
    "/wallet/broadcasttransaction": () => {
      broadcasts += 1;
      return { result: true };
    },
  });
  const [entry] = await sweepTron({ client, keys: [FROM], destination: TO, dryRun: false });
  assert.equal(entry?.status, "failed");
  assert.match(entry?.reason ?? "", /different recipient/);
  assert.equal(broadcasts, 0);
});

const IN_A_BLOCK = { blockNumber: 70_000_000, receipt: { result: "SUCCESS" } };

test("a transfer a second endpoint already knows was sent by the first one", async () => {
  const outcome = async (answer: Record<string, unknown>) => {
    const client = fakeClient({
      "/wallet/getaccount": () => ({ address: "x", balance: 5_000_000 }),
      "/wallet/createtransaction": () => transaction({}) as unknown as Record<string, unknown>,
      "/wallet/broadcasttransaction": () => answer,
      "/wallet/gettransactioninfobyid": () => IN_A_BLOCK,
    });
    return (await sweepTron({ client, keys: [FROM], destination: TO, dryRun: false }))[0]!.status;
  };
  assert.equal(await outcome({ code: "DUP_TRANSACTION_ERROR", message: "Dup transaction." }), "sent");
  assert.equal(await outcome({ code: "SIGERROR", message: "Validate signature error" }), "failed");
});

test("a transfer the network ran and refused is not reported as sent, and one not seen yet is not reported as confirmed", async () => {
  const outcome = async (answer: Record<string, unknown>) => {
    const client = fakeClient({
      "/wallet/getaccount": () => ({ address: "x", balance: 5_000_000 }),
      "/wallet/createtransaction": () => transaction({}) as unknown as Record<string, unknown>,
      "/wallet/broadcasttransaction": () => ({ result: true }),
      "/wallet/gettransactioninfobyid": () => answer,
    });
    const [entry] = await sweepTron({ client, keys: [FROM], destination: TO, dryRun: false, wait: { timeoutMs: 20, pollMs: 5 } });
    return [entry?.status, entry?.confirmed];
  };
  assert.deepEqual(await outcome({ blockNumber: 1, receipt: { result: "OUT_OF_ENERGY" } }), ["failed", true]);
  assert.deepEqual(await outcome({}), ["sent", false]);
  assert.deepEqual(await outcome(IN_A_BLOCK), ["sent", true]);
});

test("a real sweep broadcasts a verified transfer", async () => {
  const client = fakeClient({
    "/wallet/getaccount": () => ({ address: "x", balance: 5_000_000 }),
    "/wallet/createtransaction": () => transaction({}) as unknown as Record<string, unknown>,
    "/wallet/broadcasttransaction": (body) => ({ result: Array.isArray(body["signature"]) }),
    "/wallet/gettransactioninfobyid": () => IN_A_BLOCK,
  });
  const [entry] = await sweepTron({ client, keys: [FROM], destination: TO, dryRun: false });
  assert.equal(entry?.status, "sent");
  assert.equal(entry?.txHash, transaction({}).txID);
});

test("funding refuses up front when the fee wallet cannot cover every address", async () => {
  const client = fakeClient({ "/wallet/getaccount": () => ({ address: "x", balance: 1_000_000 }) });
  await assert.rejects(() => fundAndActivate({ client, feeWallet: FEE, targets: [{ index: 1, address: FROM.address }, { index: 2, address: TO }], amountSun: 1_000_000n }), /Nothing has been sent/);
  assert.deepEqual(client.calls, ["/wallet/getaccount"]);
});

test("the phone's approval sends the same signature as the key itself", async () => {
  const [byKey, byPhone] = await Promise.all([[FROM], approvedBy([FROM])].map(async (keys) => {
    let signature: unknown;
    const client = fakeClient({
      "/wallet/getaccount": () => ({ address: "x", balance: 5_000_000 }),
      "/wallet/createtransaction": () => transaction({}) as unknown as Record<string, unknown>,
      "/wallet/broadcasttransaction": (body) => { signature = body["signature"]; return { result: true }; },
      "/wallet/gettransactioninfobyid": () => IN_A_BLOCK,
    });
    const [entry] = await sweepTron({ client, keys, destination: TO, dryRun: false });
    assert.equal(entry?.status, "sent", entry?.reason);
    return signature;
  }));
  const recovery = (value: unknown): string => String((value as string[])[0]).toLowerCase().replace(/1b$/, "00").replace(/1c$/, "01");
  assert.equal(recovery(byPhone), recovery(byKey));
});
