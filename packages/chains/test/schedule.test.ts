import assert from "node:assert/strict";
import { test } from "node:test";

import { AbiCoder, getAddress, hexlify, Interface, type JsonRpcProvider, keccak256, randomBytes, recoverAddress, Signature, toUtf8Bytes, Transaction, TypedDataEncoder, Wallet } from "ethers";

import { spendingKeyAt } from "../src/keys.ts";
import { askSigners, askUsed, canSchedule, isNonce, payTogether, readSigners, readUsed, type ScheduledPayment, ScheduleError, separatorCall, signBatch, signPayments, whyNot } from "../src/schedule.ts";

const PHRASE = "test test test test test test test test test test test junk";
const USDC = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const TO = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";
const DOMAIN = { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC };
const TOKEN = new Interface(["function name() view returns (string)", "function version() view returns (string)", "function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)"]);
const MULTICALL = new Interface(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) payable returns ((bool success, bytes returnData)[] returnData)"]);

/** Answers the two questions the signer asks the token. */
const provider = {
  call: ({ data }: { data: string }) => Promise.resolve(TOKEN.encodeFunctionResult(TOKEN.parseTransaction({ data })!.name, [TOKEN.parseTransaction({ data })!.name === "name" ? DOMAIN.name : DOMAIN.version])),
  resolveName: (name: string) => Promise.resolve(name),
} as unknown as JsonRpcProvider;

const key = spendingKeyAt(PHRASE, "EVM", 0);
const sign = (payments: { to: string; value: bigint; after: number; before: number }[]) => signPayments({ key, provider, token: USDC, chainId: 8453, payments });
const AFTER = 1_830_000_000;
const coder = AbiCoder.defaultAbiCoder();

/** What a network answers to `askSigners`, worked out with ethers instead of our own code. */
function network(question: { data: string }): string {
  const [calls] = MULTICALL.decodeFunctionData("aggregate3", question.data) as unknown as [[string, boolean, string][]];
  return MULTICALL.encodeFunctionResult("aggregate3", [calls.map(([target, , data]) => {
    assert.equal(BigInt(target), 1n);
    const [hash, v, r, s] = coder.decode(["bytes32", "uint256", "bytes32", "bytes32"], data) as unknown as [string, bigint, string, string];
    try {
      return [true, coder.encode(["address"], [recoverAddress(hash, { r, s, v: Number(v) as 27 | 28 })])];
    } catch {
      return [true, "0x"];
    }
  })]);
}
const signerOf = (separator: string, from: string, payment: ScheduledPayment): string | null => readSigners(network(askSigners(separator, from, [payment])), 1)[0]!;

test("a payment for later is signed by the payer, and any change to it breaks the signature", async () => {
  const [payment] = await sign([{ to: TO.toLowerCase(), value: 1_200_500_000n, after: AFTER, before: AFTER + 604_800 }]);
  const separator = TypedDataEncoder.hashDomain(DOMAIN);
  const payer = key.address.toLowerCase();
  assert.equal(signerOf(separator, key.address, payment!), payer);
  assert.equal(payment!.to, getAddress(TO));
  assert.ok(isNonce(payment!.nonce));
  const other = Wallet.createRandom().address;
  for (const changed of [{ value: "1200500001" }, { to: other }, { after: AFTER - 1 }, { before: AFTER + 604_801 }, { nonce: `0x${"1".repeat(64)}` }]) assert.notEqual(signerOf(separator, key.address, { ...payment!, ...changed }), payer, JSON.stringify(changed));
  assert.notEqual(signerOf(separator, other, payment!), other.toLowerCase());
  assert.notEqual(signerOf(keccak256(toUtf8Bytes("another token")), key.address, payment!), payer);
  assert.throws(() => signerOf(separator, key.address, { ...payment!, signature: "0x12" }), ScheduleError);
  assert.equal(signerOf(separator, key.address, { ...payment!, signature: `0x${"11".repeat(64)}1d` }), null);
});

test("the larger twin of a signature is refused, as the token refuses it", async () => {
  const [payment] = await sign([{ to: TO, value: 5n, after: AFTER, before: AFTER + 100 }]);
  const { r, s, v } = Signature.from(payment!.signature);
  const twin = (0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n - BigInt(s)).toString(16).padStart(64, "0");
  assert.equal(signerOf(TypedDataEncoder.hashDomain(DOMAIN), key.address, { ...payment!, signature: `${r}${twin}${v === 27 ? "1c" : "1b"}` }), null);
});

test("what is written by hand is byte for byte what ethers writes", async () => {
  const line = () => ({ to: Wallet.createRandom().address, value: BigInt(hexlify(randomBytes(5))) + 1n, after: AFTER, before: AFTER + 604_800 });
  for (const count of [1, 2, 7, 40]) {
    const payments = await sign(Array.from({ length: count }, line));
    const inner = payments.map((payment) => {
      const { v, r, s } = Signature.from(payment.signature);
      return TOKEN.encodeFunctionData("transferWithAuthorization", [key.address, payment.to, payment.value, payment.after, payment.before, payment.nonce, v, r, s]);
    });
    const bundle = (target: string, calls: string[]): string => MULTICALL.encodeFunctionData("aggregate3", [calls.map((callData) => ({ target, allowFailure: true, callData }))]);
    assert.equal(payTogether(USDC, key.address, payments).data, bundle(USDC, inner));
    const views = new Interface(["function balanceOf(address)", "function authorizationState(address,bytes32)", "function DOMAIN_SEPARATOR()"]);
    const nonces = payments.map(({ nonce }) => nonce);
    assert.equal(askUsed(USDC, key.address, nonces).data, bundle(USDC, [views.encodeFunctionData("balanceOf", [key.address]), ...nonces.map((nonce) => views.encodeFunctionData("authorizationState", [key.address, nonce]))]));
    assert.equal(separatorCall, views.encodeFunctionData("DOMAIN_SEPARATOR"));
    assert.deepEqual(readSigners(network(askSigners(TypedDataEncoder.hashDomain(DOMAIN), key.address, payments)), count), payments.map(() => key.address.toLowerCase()));
  }
});

test("two payments to the same person are two payments: each has its own number", async () => {
  const line = { to: TO, value: 5_000_000n, after: AFTER, before: AFTER + 100 };
  const [first, second] = await sign([line, line]);
  assert.notEqual(first!.nonce, second!.nonce);
});

test("many payments travel in one transaction, exactly as they were signed", async () => {
  const payments = await sign([{ to: TO, value: 1n, after: AFTER, before: AFTER + 10 }, { to: key.address.replace(/.$/, "0"), value: 2n, after: AFTER, before: AFTER + 10 }].map((line) => ({ ...line, to: getAddress(line.to.toLowerCase()) })));
  const call = payTogether(USDC, key.address, payments);
  const [calls] = MULTICALL.decodeFunctionData("aggregate3", call.data) as unknown as [[string, boolean, string][]];
  assert.equal(calls.length, 2);
  calls.forEach(([target, allowFailure, data], position) => {
    assert.equal(target.toLowerCase(), USDC);
    assert.equal(allowFailure, true);
    const args = TOKEN.decodeFunctionData("transferWithAuthorization", data);
    assert.deepEqual([args[0], args[1], args[2], args[3], args[4], args[5]], [key.address, payments[position]!.to, BigInt(payments[position]!.value), BigInt(AFTER), BigInt(AFTER + 10), payments[position]!.nonce]);
    assert.ok(args[6] === 27n || args[6] === 28n);
  });
});

test("the answers about what worked, what was used and what is held are read in order", () => {
  const word = (value: bigint) => AbiCoder.defaultAbiCoder().encode(["uint256"], [value]);
  const answer = (entries: [boolean, string][]) => MULTICALL.encodeFunctionResult("aggregate3", [entries]);
  const reason = `0x08c379a0${AbiCoder.defaultAbiCoder().encode(["string"], ["Blacklistable: account is blacklisted"]).slice(2)}`;
  assert.deepEqual(whyNot(answer([[true, "0x"], [false, reason], [false, "0x"]]), 3), [null, "Blacklistable: account is blacklisted", "refused"]);
  assert.deepEqual(readUsed(answer([[true, word(7n)], [true, word(1n)], [true, word(0n)]]), 2), { balance: 7n, used: [true, false] });
  assert.throws(() => readUsed(answer([[false, "0x"]]), 0), ScheduleError);
  // Nodes in trouble cut answers short, answer another question, or answer with nothing.
  for (const broken of ["0x", "0x12", answer([[true, word(7n)]]), answer([[true, word(7n)], [true, word(1n)]]).slice(0, 200), `0x${"ff".repeat(400)}`]) assert.throws(() => readUsed(broken, 1), ScheduleError, broken.slice(0, 20));
  assert.match(askUsed(USDC, key.address, [`0x${"2".repeat(64)}`]).data, /^0x82ad56cb/);
});

test("the envelope is byte for byte what ethers signs, whatever its size and numbers", async () => {
  const sizes = [0, 1, 2, 54, 55, 56, 57, 255, 256, 300, 65_535, 65_536];
  for (const [index, size] of sizes.entries()) {
    const wallet = Wallet.createRandom();
    const data = size === 1 ? "0x05" : hexlify(randomBytes(size));
    const fields = { chainId: [1, 137, 8453, 42161][index % 4]!, nonce: [0, 1, 127, 128, 70_000][index % 5]!, gasLimit: 80_000n + BigInt(size), maxFeePerGas: BigInt(hexlify(randomBytes(6))), maxPriorityFeePerGas: index % 2 ? 1_000n : 0n };
    const expected = await wallet.signTransaction({ type: 2, value: 0n, to: getAddress(TO), data, ...fields });
    assert.deepEqual(signBatch(wallet.privateKey, { to: TO, data }, fields), { raw: expected, hash: keccak256(expected) }, `${size} bytes`);
  }
});

test("whoever sends them signs only the envelope", () => {
  const wallet = Wallet.createRandom();
  const { raw, hash } = signBatch(wallet.privateKey.slice(2), { to: TO, data: "0x1234" }, { chainId: 8453, nonce: 7, gasLimit: 170_000n, maxFeePerGas: 20n, maxPriorityFeePerGas: 10n });
  const sent = Transaction.from(raw);
  assert.deepEqual([sent.from, sent.to, sent.nonce, sent.value, sent.gasLimit, sent.hash], [wallet.address, TO, 7, 0n, 170_000n, hash]);
});

test("only USDC on networks where a transfer costs about a cent", async () => {
  assert.equal(canSchedule(8453, USDC), true);
  assert.equal(canSchedule(84532, "0x036CbD53842c5426634e7929541eC2318f3dCF7e"), true);
  assert.equal(canSchedule(1, "0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"), false);
  assert.equal(canSchedule(56, "0x8ac76a51cc950d9822d68b83fe1ad97b32cd580d"), false);
  assert.equal(canSchedule(null, USDC), false);
  await assert.rejects(signPayments({ key: { ...key, privateKey: "" }, provider, token: USDC, chainId: 8453, payments: [] }), /kept by the phone/);
});
