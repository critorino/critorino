import assert from "node:assert/strict";
import { test } from "node:test";

import { AbiCoder, JsonRpcProvider, Transaction, verifyTypedData, type JsonRpcPayload, type JsonRpcResult } from "ethers";

import { gasOffer, NATIVE_TRANSFER_GAS, offerCeiling, readEvmBalances, signGaslessTransfer, supportsGasless, sweepEvm } from "../src/evm.ts";
import { spendingKeyAt } from "../src/keys.ts";
import { approvedBy } from "./approved.ts";

const PHRASE = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const KEY = spendingKeyAt(PHRASE, "EVM", 1);
const FEE_WALLET = spendingKeyAt(PHRASE, "EVM", 0);
const DESTINATION = spendingKeyAt(PHRASE, "EVM", 5).address;
const USDT = "0xdAC17F958D2ee523a2206206994597C13D831ec7";
const USDC_BASE = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const GAS_PRICE = 1_000_000_000n;
const coder = AbiCoder.defaultAbiCoder();

interface Chain {
  native: Record<string, bigint>;
  tokens: Record<string, Record<string, bigint>>;
  multicall?: boolean;
  failBalanceFor?: string;
  /** With a base fee the network is priced as Ethereum, Base and Arbitrum are. */
  baseFee?: bigint;
  tip?: bigint;
  coinGas?: bigint;
  writing?: bigint;
  /** What happens on the network after each transaction. */
  after?: (chain: Chain) => void;
}

class FakeNode extends JsonRpcProvider {
  readonly chain: Chain;
  readonly sent: string[] = [];
  constructor(chain: Chain, chainId = 1) {
    super("http://fake", chainId, { staticNetwork: true, batchMaxCount: 1, cacheTimeout: -1 });
    this.chain = chain;
  }
  override async _send(payload: JsonRpcPayload | JsonRpcPayload[]): Promise<JsonRpcResult[]> {
    const list = Array.isArray(payload) ? payload : [payload];
    return list.map((request) => ({ id: request.id, result: this.answer(request.method, request.params as unknown[]) }));
  }
  private answer(method: string, params: unknown[]): unknown {
    const hex = (value: bigint): string => `0x${value.toString(16)}`;
    switch (method) {
      case "eth_chainId":
        return "0x1";
      case "eth_gasPrice":
        return hex(this.chain.baseFee === undefined ? GAS_PRICE : this.chain.baseFee + (this.chain.tip ?? 0n));
      case "eth_maxPriorityFeePerGas":
        return hex(this.chain.tip ?? 0n);
      case "eth_blockNumber":
        return "0x10";
      case "eth_getBlockByNumber":
        return {
          hash: `0x${"11".repeat(32)}`, parentHash: `0x${"22".repeat(32)}`, number: "0x10", timestamp: "0x1", nonce: "0x0000000000000000",
          difficulty: "0x0", gasLimit: "0x1c9c380", gasUsed: "0x0", miner: `0x${"00".repeat(20)}`, extraData: "0x", transactions: [],
          ...(this.chain.baseFee === undefined ? {} : { baseFeePerGas: hex(this.chain.baseFee) }),
        };
      case "eth_getBalance": {
        const address = String(params[0]).toLowerCase();
        if (address === this.chain.failBalanceFor?.toLowerCase()) throw new Error("node refused");
        return hex(this.chain.native[address] ?? 0n);
      }
      case "eth_estimateGas":
        return hex((params[0] as { data?: string }).data ? 50_000n : this.chain.coinGas ?? NATIVE_TRANSFER_GAS);
      case "eth_call": {
        const call = params[0] as { to: string; data: string };
        const to = call.to.toLowerCase();
        if (to === "0xca11bde05977b3631167028862be2a173976ca11") {
          if (!this.chain.multicall) throw new Error("no multicall here");
          return this.multicall(call.data);
        }
        if (to === "0x420000000000000000000000000000000000000f") return coder.encode(["uint256"], [this.chain.writing ?? 0n]);
        return this.tokenCall(to, call.data);
      }
      case "eth_getTransactionCount":
        return "0x4";
      case "eth_sendRawTransaction": {
        const { from, to, value, gasLimit, maxFeePerGas, gasPrice, hash } = Transaction.from(String(params[0]));
        const [payer, receiver] = [lower(from!), lower(to!)];
        const held = this.chain.native[payer] ?? 0n;
        if (held < value + gasLimit * (maxFeePerGas ?? gasPrice ?? 0n) + (this.chain.writing ?? 0n)) throw Object.assign(new Error("insufficient funds for gas * price + value"), { code: "INSUFFICIENT_FUNDS" });
        this.chain.native[payer] = held - value;
        this.chain.native[receiver] = (this.chain.native[receiver] ?? 0n) + value;
        this.sent.push(String(params[0]));
        this.chain.after?.(this.chain);
        return hash;
      }
      case "eth_getTransactionReceipt":
        return {
          transactionHash: params[0], transactionIndex: "0x0", blockHash: `0x${"11".repeat(32)}`, blockNumber: "0x10", from: KEY.address, to: DESTINATION, cumulativeGasUsed: "0x5208",
          gasUsed: "0x5208", effectiveGasPrice: hex(GAS_PRICE), contractAddress: null, logs: [], logsBloom: `0x${"00".repeat(256)}`, status: "0x1", type: "0x0",
        };
      default:
        throw new Error(`unexpected ${method}`);
    }
  }
  private tokenCall(token: string, data: string): string {
    if (data.startsWith("0x70a08231")) {
      const holder = `0x${data.slice(-40)}`.toLowerCase();
      return coder.encode(["uint256"], [this.chain.tokens[token]?.[holder] ?? 0n]);
    }
    if (data.startsWith("0x06fdde03")) return coder.encode(["string"], ["USD Coin"]);
    if (data.startsWith("0x54fd4d50")) return coder.encode(["string"], ["2"]);
    if (data.startsWith("0xe94a0102")) return coder.encode(["bool"], [false]);
    throw new Error("unknown token call");
  }
  private multicall(data: string): string {
    const [calls] = coder.decode(["(address,bool,bytes)[]"], `0x${data.slice(10)}`) as unknown as [[string, boolean, string][]];
    const results = calls.map(([target, , callData]) => {
      if (target.toLowerCase() === "0xca11bde05977b3631167028862be2a173976ca11") {
        const holder = `0x${callData.slice(-40)}`.toLowerCase();
        return [true, coder.encode(["uint256"], [this.chain.native[holder] ?? 0n])];
      }
      return [true, this.tokenCall(target.toLowerCase(), callData)];
    });
    return coder.encode(["(bool,bytes)[]"], [results]);
  }
}

const lower = (address: string): string => address.toLowerCase();

test("everything minus the fee leaves, whatever a transfer costs on that network", async () => {
  const all = 10n ** 16n;
  const swept = async (chainId: number, extra: Partial<Chain>) => {
    const node = new FakeNode({ native: { [lower(KEY.address)]: all }, tokens: {}, ...extra }, chainId);
    const [entry] = await sweepEvm({ provider: node, chainId, keys: [KEY], destination: DESTINATION, dryRun: false });
    assert.equal(entry?.status, "sent", entry?.reason);
    return all - BigInt(entry!.amountAtomic!);
  };
  assert.equal(await swept(1, { baseFee: 130_000_000n, tip: 124n }), NATIVE_TRANSFER_GAS * 260_000_124n);
  assert.equal(await swept(56, {}), NATIVE_TRANSFER_GAS * GAS_PRICE, "a network without a base fee");
  assert.equal(await swept(42161, { baseFee: 20_000_000n, coinGas: 36_000n }), 45_000n * 40_000_000n, "Arbitrum counts writing on Ethereum as gas");
  assert.equal(await swept(8453, { baseFee: 5_000_000n, tip: 1_000_000n, writing: 900_000_000_000n }), NATIVE_TRANSFER_GAS * 11_000_000n + 1_800_000_000_000n, "Base charges for it apart");
});

test("a balance that only covers its own fee stays", async () => {
  const node = new FakeNode({ native: { [lower(KEY.address)]: NATIVE_TRANSFER_GAS * GAS_PRICE }, tokens: {} });
  const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION });
  assert.equal(entry?.status, "skipped");
});

test("what a check approves is enough for the transfer that follows, at the prices networks really report", async () => {
  for (const [baseFee, tip] of [[130_527_287n, 124n], [5_000_000n, 1_000_000n], [20_000_000n, 0n], [184_900_000_000n, 25_000_000_000n]] as const) {
    const node = new FakeNode({ native: { [lower(KEY.address)]: 10n ** 18n }, tokens: {}, baseFee, tip });
    const maxGasPriceWei = offerCeiling((await gasOffer(node)).price);
    const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION, maxGasPriceWei, dryRun: false });
    assert.equal(entry?.status, "sent", entry?.reason);
  }
});

test("a fee that rises while address 0 funds a transfer does not leave it short", async () => {
  const node = new FakeNode({
    native: { [lower(FEE_WALLET.address)]: 10n ** 18n }, tokens: { [lower(USDT)]: { [lower(KEY.address)]: 25_000_000n } }, baseFee: GAS_PRICE, tip: 0n,
    after: (chain) => { chain.baseFee = (chain.baseFee! * 9n) / 8n; },
  });
  const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION, token: USDT, asset: "USDT", feeWallet: FEE_WALLET, dryRun: false });
  assert.equal(entry?.status, "sent", entry?.reason);
  assert.equal(node.sent.length, 2);
  assert.deepEqual(node.sent.map((raw) => Transaction.from(raw).maxFeePerGas), [2n * GAS_PRICE, 2n * GAS_PRICE]);
});

test("a long list asks the price again for each address, and stops at the approved one", async () => {
  const keys = [1, 2, 3].map((index) => spendingKeyAt(PHRASE, "EVM", index));
  const node = new FakeNode({ native: Object.fromEntries(keys.map((key) => [lower(key.address), 10n ** 17n])), tokens: {}, baseFee: GAS_PRICE, after: (chain) => { chain.baseFee = (chain.baseFee! * 13n) / 10n; } });
  const entries = await sweepEvm({ provider: node, chainId: 1, keys, destination: DESTINATION, maxGasPriceWei: offerCeiling(2n * GAS_PRICE), dryRun: false });
  assert.deepEqual(entries.map((entry) => entry.status), ["sent", "sent", "failed"]);
  assert.match(entries[2]!.reason!, /rose above the most you approved/);
  assert.equal(entries[2]!.unsure, undefined);
});

test("gasless transfers are offered only for tokens that implement them", () => {
  assert.ok(supportsGasless(8453, USDC_BASE));
  assert.ok(!supportsGasless(1, USDT));
  assert.ok(!supportsGasless(56, USDC_BASE));
});

test("a native dry run reports what would move and broadcasts nothing", async () => {
  const node = new FakeNode({ native: { [lower(KEY.address)]: 10n ** 16n }, tokens: {} });
  const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION });
  assert.equal(entry?.status, "simulated");
  assert.equal(entry?.amountAtomic, (10n ** 16n - NATIVE_TRANSFER_GAS * GAS_PRICE).toString());
  assert.equal(entry?.feeAtomic, (NATIVE_TRANSFER_GAS * GAS_PRICE).toString());
  assert.equal(node.sent.length, 0);
});

test("a gas price above the approved ceiling stops the run before anything is sent", async () => {
  const node = new FakeNode({ native: { [lower(KEY.address)]: 10n ** 16n }, tokens: {} });
  await assert.rejects(() => sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION, maxGasPriceWei: GAS_PRICE - 1n }), /above the most you approved/);
});

test("a token holder with no gas and no fee wallet is skipped with the shortfall", async () => {
  const node = new FakeNode({ native: {}, tokens: { [lower(USDT)]: { [lower(KEY.address)]: 25_000_000n } } });
  const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION, token: USDT, asset: "USDT" });
  assert.equal(entry?.status, "skipped");
  assert.equal(entry?.neededAtomic, ((50_000n * 125n) / 100n * GAS_PRICE).toString());
});

test("with a fee wallet the same holder can move, as long as that wallet can pay for everybody", async () => {
  const other = spendingKeyAt(PHRASE, "EVM", 2);
  for (const [token, chainId, signers] of [[USDT, 1, [KEY, other]], [USDC_BASE, 8453, [KEY, other]], [USDC_BASE, 8453, approvedBy([KEY, other])]] as const) {
    const each = token === USDT ? ((50_000n * 125n) / 100n + NATIVE_TRANSFER_GAS) * GAS_PRICE : (signers[0]!.signer ? 150_000n : 62_500n) * GAS_PRICE;
    const holders = { [lower(token)]: { [lower(KEY.address)]: 25_000_000n, [lower(other.address)]: 5_000_000n } };
    const check = (native: bigint) => sweepEvm({ provider: new FakeNode({ native: { [lower(FEE_WALLET.address)]: native }, tokens: holders }, chainId), chainId, keys: signers, destination: DESTINATION, token, asset: "USDT", feeWallet: FEE_WALLET });
    const rich = await check(each * 2n);
    assert.deepEqual(rich.map((entry) => [entry.status, entry.amountAtomic, entry.feeAtomic]), [["simulated", "25000000", each.toString()], ["simulated", "5000000", each.toString()]]);
    const poor = await check(each * 2n - 1n);
    assert.deepEqual(poor.map((entry) => entry.status), ["simulated", "skipped"]);
    assert.equal(poor[1]!.reason, "address 0 pays the fees and needs 0.000000000000000001 more of the network's own coin");
  }
});

test("a capped amount moves only the cap and is marked partial", async () => {
  const node = new FakeNode({ native: { [lower(KEY.address)]: 10n ** 18n }, tokens: { [lower(USDT)]: { [lower(KEY.address)]: 25_000_000n } } });
  const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: DESTINATION, token: USDT, amounts: new Map([[KEY.address, 10_000_000n]]) });
  assert.equal(entry?.amountAtomic, "10000000");
  assert.equal(entry?.partial, true);
});

test("the destination itself is never swept into itself", async () => {
  const node = new FakeNode({ native: {}, tokens: {} });
  const [entry] = await sweepEvm({ provider: node, chainId: 1, keys: [KEY], destination: KEY.address });
  assert.equal(entry?.status, "skipped");
});

test("balances come from one multicall when the chain has it", async () => {
  const node = new FakeNode({ multicall: true, native: { [lower(KEY.address)]: 7n }, tokens: { [lower(USDT)]: { [lower(KEY.address)]: 9n } } });
  assert.deepEqual(await readEvmBalances(node, [KEY.address, DESTINATION], USDT), [
    { address: KEY.address, native: 7n, token: 9n },
    { address: DESTINATION, native: 0n, token: 0n },
  ]);
});

test("a balance that cannot be read is unknown, never zero", async () => {
  const node = new FakeNode({ native: { [lower(KEY.address)]: 7n }, tokens: {}, failBalanceFor: DESTINATION });
  const balances = await readEvmBalances(node, [KEY.address, DESTINATION]);
  assert.equal(balances[0]?.native, 7n);
  assert.equal(balances[1]?.native, null);
});

test("a gasless authorisation is signed by the holder and binds the destination", async () => {
  const node = new FakeNode({ native: {}, tokens: {} }, 8453);
  const signed = await signGaslessTransfer({ key: KEY, token: USDC_BASE, chainId: 8453, to: DESTINATION, value: 5n, provider: node, now: 0 });
  const recovered = verifyTypedData(
    { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC_BASE },
    { TransferWithAuthorization: [
      { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
      { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
    ] },
    { from: signed.from, to: signed.to, value: signed.value, validAfter: signed.validAfter, validBefore: signed.validBefore, nonce: signed.nonce },
    { v: signed.v, r: signed.r, s: signed.s },
  );
  assert.equal(recovered, KEY.address);
  assert.equal(signed.to, DESTINATION);
  assert.equal(signed.validBefore, 3600n);
});

test("the phone's approval sends the same bytes as the key itself, for coins and for tokens", async () => {
  for (const token of [null, USDT]) {
    const sent = await Promise.all([[KEY], approvedBy([KEY])].map(async (keys) => {
      const node = new FakeNode({ native: { [lower(KEY.address)]: 10n ** 18n }, tokens: { [lower(USDT)]: { [lower(KEY.address)]: 25_000_000n } } });
      const [entry] = await sweepEvm({ provider: node, chainId: 1, keys, destination: DESTINATION, token, dryRun: false });
      assert.equal(entry?.status, "sent", entry?.reason);
      return node.sent;
    }));
    assert.equal(sent[0]?.length, 1);
    assert.deepEqual(sent[1], sent[0]);
    assert.equal(Transaction.from(sent[0]![0]!).from, KEY.address);
  }
});
