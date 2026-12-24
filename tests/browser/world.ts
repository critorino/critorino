// A small make-believe internet: balances, prices and services that the tests control. No request leaves
// the computer, so a test may "send" money and nothing real moves.
import type { BrowserContext, Route } from "@playwright/test";
import { Interface, Transaction, toBeHex, verifyTypedData, zeroPadValue } from "ethers";

import { tronAddressFromEvm } from "../../packages/chains/src/keys.ts";
import { payMonero, type SentMonero } from "../../packages/chains/test/monero-sender.ts";

const MULTICALL = "0xca11bde05977b3631167028862be2a173976ca11";
const CALLS = new Interface([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[] returnData)",
  "function getEthBalance(address addr) view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
  "function transfer(address to, uint256 amount) returns (bool)",
  "function name() view returns (string)",
  "function version() view returns (string)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
]);
export const AUTHORIZATION = { TransferWithAuthorization: ["from:address", "to:address", "value:uint256", "validAfter:uint256", "validBefore:uint256", "nonce:bytes32"].map((field) => ({ name: field.split(":")[0]!, type: field.split(":")[1]! })) };
const HEAD = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
const EVM_HOSTS: Record<string, string> = {
  "ethereum-rpc.publicnode.com": "ETHEREUM", "eth.drpc.org": "ETHEREUM", "base-rpc.publicnode.com": "BASE", "mainnet.base.org": "BASE", "arbitrum-one-rpc.publicnode.com": "ARBITRUM", "arb1.arbitrum.io": "ARBITRUM",
  "polygon-bor-rpc.publicnode.com": "POLYGON", "polygon.drpc.org": "POLYGON", "bsc-rpc.publicnode.com": "BNB", "bsc-dataseed.bnbchain.org": "BNB",
};
const CHAIN_IDS: Record<string, number> = { ETHEREUM: 1, BASE: 8453, ARBITRUM: 42161, POLYGON: 137, BNB: 56 };

export const USDC_BASE = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
const EXPLORERS: Record<string, string> = { "eth.blockscout.com": "ETHEREUM", "base.blockscout.com": "BASE", "arbitrum.blockscout.com": "ARBITRUM", "polygon.blockscout.com": "POLYGON" };
export const GWEI = 1_000_000_000n;
/** As Ethereum reports them: nearly all of the price is the base fee, and wallets offer twice that. */
const BASE_FEE = 130_000_000n;
const TIP = 100_000n;

export interface SentTransaction {
  network: string;
  from: string;
  to: string;
  value: bigint;
  token: string | null;
  recipient: string;
  amount: bigint;
}

class LostAnswer extends Error {}

const MONERO_NODES = new Set(["xmr-node.cakewallet.com", "node.monerosafe.com", "xmr1.doggett.tech", "node.xmr.surf", "xmr.unshakled.net"]);

export class World {
  /** network:address or network:token:address, all lower case. */
  readonly held = new Map<string, bigint>();
  readonly sent: SentTransaction[] = [];
  readonly #transfers: { network: string; address: string; item: object }[] = [];
  readonly unknown: string[] = [];
  readonly down = new Set<string>();
  bitcoin = new Map<string, { txid: string; value: number; confirmed: boolean }[]>();
  bitcoinSent: string[] = [];
  purchase = "paying";
  readonly bought: { to: string; address: string }[] = [];
  /** Through the exchange service every coin is one payment. Straight to the buyer, the card sells fewer and Bitcoin takes two steps. */
  cardPays: "exchange" | "buyer" = "exchange";
  swap = "waiting";
  card = "created";
  services = { buy: true, swap: true };
  /** The visitor is where the exchange accepts nobody. */
  away = false;
  /** The purchase service no longer has what is asked for, as after its records are deleted. */
  forgotten = false;
  /** What our site says about new versions, or nothing. */
  newest: { version: string; safeFrom: string } | null = null;
  #moneroSent: (SentMonero & { height: number | null })[] = [];
  #moneroHeight = 3_833_600;
  /** A transfer to this address is taken and its answer is lost, as when a connection drops. */
  loseAnswerTo: string | null = null;
  /** A transfer to this address is refused by the network. */
  refuse: string | null = null;
  /** Transfers are answered once this is over, as on a slow network. */
  waits: Promise<void> | null = null;
  /** Whether our own server has prices, as when the price service refuses it. */
  served: "live" | "fallback" = "live";
  prices: Record<string, number> = { bitcoin: 100_000, ethereum: 4_000, binancecoin: 900, solana: 200, monero: 400, "usd-coin": 1, tether: 1, tron: 0.3, "polygon-ecosystem-token": 0.4 };
  #nonces = new Map<string, number>();
  #receipts = new Map<string, object>();

  give(network: string, address: string, amount: bigint, token: string | null = null): void {
    const key = [network, ...(token ? [token] : []), address].join(":").toLowerCase();
    this.held.set(key, (this.held.get(key) ?? 0n) + amount);
  }

  /** A token transfer as the explorer lists it. Its balance is another matter: a fake one has none. */
  list(network: string, address: string, amount: bigint, contract: string, symbol: string): void {
    this.#transfers.unshift({ network, address: address.toLowerCase(), item: { transaction_hash: `0x${String(this.#transfers.length + 1).padStart(64, "a")}`, token: { address_hash: contract, symbol }, total: { value: String(amount), decimals: "6" }, from: { hash: `0x${"9".repeat(40)}` }, to: { hash: address }, timestamp: new Date().toISOString() } });
  }

  #balance(network: string, address: string, token: string | null = null): bigint {
    return this.held.get([network, ...(token ? [token] : []), address].join(":").toLowerCase()) ?? 0n;
  }

  #call(network: string, to: string, data: string): string {
    const target = to.toLowerCase();
    const method = CALLS.parseTransaction({ data });
    if (target === MULTICALL && method?.name === "aggregate3") {
      const results = (method.args[0] as [string, boolean, string][]).map(([inner, , callData]) => [true, this.#call(network, inner, callData)]);
      return CALLS.encodeFunctionResult("aggregate3", [results]);
    }
    if (method?.name === "getEthBalance") return zeroPadValue(toBeHex(this.#balance(network, String(method.args[0]))), 32);
    if (method?.name === "balanceOf") return zeroPadValue(toBeHex(this.#balance(network, String(method.args[0]), target)), 32);
    if (method?.name === "name") return CALLS.encodeFunctionResult("name", ["USD Coin"]);
    if (method?.name === "version") return CALLS.encodeFunctionResult("version", ["2"]);
    if (method?.name === "authorizationState") return CALLS.encodeFunctionResult("authorizationState", [false]);
    if (method?.name === "transferWithAuthorization") return "0x";
    if (method?.name === "transfer") return zeroPadValue("0x01", 32);
    return "0x";
  }

  #rpc(network: string, method: string, params: unknown[]): unknown {
    const at = (index: number): string => String(params[index]);
    switch (method) {
      case "eth_chainId": return toBeHex(CHAIN_IDS[network] ?? 1);
      case "eth_blockNumber": return "0x1234567";
      case "eth_gasPrice": return toBeHex(BASE_FEE + TIP);
      case "eth_maxPriorityFeePerGas": return toBeHex(TIP);
      case "eth_getBalance": return toBeHex(this.#balance(network, at(0)));
      case "eth_getTransactionCount": return toBeHex(this.#nonces.get(`${network}:${at(0).toLowerCase()}`) ?? 0);
      case "eth_getCode": return "0x";
      case "eth_getBlockByNumber": return { number: "0x1234567", hash: `0x${"11".repeat(32)}`, parentHash: `0x${"10".repeat(32)}`, timestamp: toBeHex(Math.floor(Date.now() / 1000)), nonce: "0x0000000000000000", difficulty: "0x0", gasLimit: "0x1c9c380", gasUsed: "0x0", miner: `0x${"00".repeat(20)}`, extraData: "0x", baseFeePerGas: toBeHex(BASE_FEE), transactions: [] };
      case "eth_estimateGas": return (params[0] as { data?: string }).data && (params[0] as { data?: string }).data !== "0x" ? toBeHex(52_000) : toBeHex(21_000);
      case "eth_call": return this.#call(network, String((params[0] as { to: string }).to), String((params[0] as { data: string }).data));
      case "eth_sendRawTransaction": return this.#send(network, at(0));
      case "eth_getTransactionReceipt": return this.#receipts.get(at(0)) ?? null;
      case "eth_getTransactionByHash": return null;
      default: this.unknown.push(`${network} ${method}`); return null;
    }
  }

  #send(network: string, raw: string): string {
    const transaction = Transaction.from(raw);
    const [from, to, hash] = [transaction.from ?? "", transaction.to ?? "", transaction.hash ?? ""];
    if (Number(transaction.chainId) !== CHAIN_IDS[network]) throw new Error("wrong chain");
    const call = transaction.data !== "0x" ? CALLS.parseTransaction({ data: transaction.data }) : null;
    const token = call ? to.toLowerCase() : null;
    const authorised = call?.name === "transferWithAuthorization";
    if (call && !authorised && call.name !== "transfer") throw new Error(`unexpected call ${call.name}`);
    const payer = authorised ? String(call.args[0]) : from;
    const recipient = call ? String(call.args[authorised ? 1 : 0]) : to;
    const amount = call ? BigInt(call.args[authorised ? 2 : 1] as bigint) : transaction.value;
    if (authorised) {
      const [owner, target, value, validAfter, validBefore, nonce, v, r, s] = call.args as unknown as [string, string, bigint, bigint, bigint, string, bigint, string, string];
      const signer = verifyTypedData({ name: "USD Coin", version: "2", chainId: CHAIN_IDS[network]!, verifyingContract: to }, AUTHORIZATION, { from: owner, to: target, value, validAfter, validBefore, nonce }, { v: Number(v), r, s });
      if (signer !== owner) throw new Error("the authorisation is not signed by its owner");
    }
    const needed = transaction.value + transaction.gasLimit * (transaction.maxFeePerGas ?? transaction.gasPrice ?? 0n);
    if (recipient.toLowerCase() === this.refuse?.toLowerCase() || this.#balance(network, from) < needed) throw new Error("insufficient funds for gas * price + value");
    this.give(network, payer, -amount, token);
    this.give(network, recipient, amount, token);
    this.sent.push({ network, from: payer, to, value: transaction.value, token, recipient, amount });
    const nonceKey = `${network}:${from.toLowerCase()}`;
    this.#nonces.set(nonceKey, (this.#nonces.get(nonceKey) ?? 0) + 1);
    this.#receipts.set(hash, { transactionHash: hash, transactionIndex: "0x0", blockHash: `0x${"11".repeat(32)}`, blockNumber: "0x1234567", from, to, cumulativeGasUsed: "0x5208", gasUsed: "0x5208", effectiveGasPrice: toBeHex(BASE_FEE + TIP), contractAddress: null, logs: [], logsBloom: `0x${"00".repeat(256)}`, status: "0x1", type: "0x2" });
    if (recipient.toLowerCase() === this.loseAnswerTo?.toLowerCase()) throw new LostAnswer();
    return hash;
  }

  #answer(url: URL, method: string, body: string): { status?: number; json?: unknown; text?: string } {
    const network = EVM_HOSTS[url.hostname];
    if (network) {
      const calls = JSON.parse(body) as { id: number; method: string; params: unknown[] } | { id: number; method: string; params: unknown[] }[];
      const one = (call: { id: number; method: string; params: unknown[] }): object => {
        try {
          return { jsonrpc: "2.0", id: call.id, result: this.#rpc(network, call.method, call.params ?? []) };
        } catch (error) {
          if (error instanceof LostAnswer) throw error;
          return { jsonrpc: "2.0", id: call.id, error: { code: -32000, message: (error as Error).message } };
        }
      };
      return { json: Array.isArray(calls) ? calls.map(one) : one(calls) };
    }
    if (url.hostname === "critorino.com" && url.pathname === "/downloads.json") return this.newest ? { json: this.newest } : { status: 404, text: "" };
    if (url.hostname === "mempool.space" || url.hostname === "blockstream.info") return this.#esplora(url.pathname.replace(/^\/(?:testnet4\/)?api/, ""), body);
    if (MONERO_NODES.has(url.hostname)) return { json: this.#monero(url.pathname, body) };
    if (url.hostname === "api.trongrid.io") return this.#tron(url.pathname, body);
    if (url.hostname.includes("solana")) return this.#solana(body);
    if (url.hostname === "api.coingecko.com") return { json: Object.fromEntries(Object.entries(this.prices).map(([id, usd]) => [id, { usd }])) };
    if (url.hostname === "coins.llama.fi") return { json: { coins: Object.fromEntries(Object.entries(this.prices).map(([id, price]) => [`coingecko:${id}`, { price, timestamp: Date.now() / 1000 }])) } };
    if (EXPLORERS[url.hostname]) {
      const address = /^\/api\/v2\/addresses\/([^/]+)\/token-transfers$/.exec(url.pathname)?.[1]?.toLowerCase();
      return { json: { items: this.#transfers.filter((entry) => entry.network === EXPLORERS[url.hostname] && entry.address === address).map(({ item }) => item), next_page_params: null } };
    }
    if (/^(?:ramp|swap|card)\.critorino\.com$/.test(url.hostname)) return this.#service(url, method, body);
    this.unknown.push(url.href);
    return { status: 404, json: {} };
  }

  #esplora(path: string, body: string): { status?: number; json?: unknown; text?: string } {
    const address = /^\/address\/([^/]+)/.exec(path)?.[1] ?? "";
    const coins = this.bitcoin.get(address) ?? [];
    const sum = (confirmed: boolean): number => coins.filter((coin) => coin.confirmed === confirmed).reduce((total, coin) => total + coin.value, 0);
    if (path.endsWith("/utxo")) return { json: coins.map((coin) => ({ txid: coin.txid, vout: 0, value: coin.value, status: { confirmed: coin.confirmed } })) };
    if (path.endsWith("/txs")) return { json: [] };
    if (address) return { json: { address, chain_stats: { funded_txo_sum: sum(true), spent_txo_sum: 0, tx_count: coins.length }, mempool_stats: { funded_txo_sum: sum(false), spent_txo_sum: 0, tx_count: 0 } } };
    if (path === "/v1/fees/recommended") return { json: { fastestFee: 6, halfHourFee: 5, hourFee: 4, economyFee: 2, minimumFee: 1 } };
    if (path === "/tx") { this.bitcoinSent.push(body); return { text: "ab".repeat(32) }; }
    this.unknown.push(`bitcoin ${path}`);
    return { status: 404, text: "" };
  }

  /** Sends Monero to an address. It waits until `mineMonero` puts it in a block. */
  payMonero(address: string, amount: bigint, options: { unlock?: bigint } = {}): SentMonero {
    const sent = payMonero(address, amount, { ...options, seed: this.#moneroSent.length + 1 });
    this.#moneroSent.push({ ...sent, height: null });
    return sent;
  }

  mineMonero(): void {
    for (const sent of this.#moneroSent) sent.height ??= this.#moneroHeight;
    this.#moneroHeight += 1;
  }

  #monero(path: string, body: string): unknown {
    const asked = JSON.parse(body || "{}") as { params?: { height: number }; txs_hashes?: string[] };
    if (path === "/get_height") return { status: "OK", height: this.#moneroHeight };
    if (path === "/json_rpc") {
      const height = asked.params?.height ?? 0;
      return { result: { status: "OK", block_header: { height, timestamp: Math.floor(Date.now() / 1000) - (this.#moneroHeight - height) * 5 }, tx_hashes: this.#moneroSent.filter((sent) => sent.height === height).map(({ id }) => id) } };
    }
    if (path === "/get_transaction_pool_hashes") return { status: "OK", tx_hashes: this.#moneroSent.filter((sent) => sent.height === null).map(({ id }) => id) };
    if (path === "/get_transactions") {
      return { status: "OK", txs: this.#moneroSent.filter(({ id }) => asked.txs_hashes?.includes(id)).map(({ id, pruned, prunableHash, height }) => ({ tx_hash: id, pruned_as_hex: pruned, prunable_hash: prunableHash, in_pool: height === null, ...(height === null ? {} : { block_height: height }) })) };
    }
    this.unknown.push(`monero ${path}`);
    return {};
  }

  #tron(path: string, body: string): { json: unknown } {
    if (/^\/v1\/accounts\/[^/]+\/transactions/.test(path)) return { json: { success: true, data: [] } };
    const address = /^\/v1\/accounts\/([^/]+)$/.exec(path)?.[1];
    if (address) return { json: { success: true, data: [{ balance: Number(this.#balance("TRON", address)), trc20: [{ TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t: String(this.#balance("TRON", address, "USDT")) }] }] } };
    const asked = (): Record<string, string> => JSON.parse(body) as Record<string, string>;
    if (path === "/wallet/getaccount") {
      const owner = tronAddressFromEvm(`0x${asked()["address"]!.slice(2)}`);
      const held = Number(this.#balance("TRON", owner));
      return { json: held || this.#balance("TRON", owner, "USDT") ? { address: asked()["address"], balance: held } : {} };
    }
    if (path === "/wallet/getaccountresource") return { json: { freeNetLimit: 600, freeNetUsed: 0 } };
    if (path === "/wallet/getchainparameters") return { json: { chainParameter: [{ key: "getEnergyFee", value: 100 }, { key: "getTransactionFee", value: 1000 }, { key: "getCreateNewAccountFeeInSystemContract", value: 1_000_000 }, { key: "getCreateAccountFee", value: 100_000 }] } };
    if (path === "/wallet/triggerconstantcontract") {
      if (asked()["function_selector"]!.startsWith("aggregate3(")) {
        const [calls] = CALLS.decodeFunctionData("aggregate3", `${CALLS.getFunction("aggregate3")!.selector}${asked()["parameter"]}`) as unknown as [{ callData: string }[]];
        const held = calls.map(({ callData }) => {
          const call = CALLS.parseTransaction({ data: callData })!;
          return [true, zeroPadValue(toBeHex(this.#balance("TRON", tronAddressFromEvm(call.args[0] as string), call.name === "balanceOf" ? "USDT" : undefined)), 32)];
        });
        return { json: { result: { result: true }, constant_result: [CALLS.encodeFunctionResult("aggregate3", [held]).slice(2)] } };
      }
      if (asked()["function_selector"] === "transfer(address,uint256)") return { json: { result: { result: true }, energy_used: 64_285, transaction: { ret: [{}] } } };
      const owner = tronAddressFromEvm(`0x${asked()["owner_address"]!.slice(2)}`);
      return { json: { result: { result: true }, constant_result: [this.#balance("TRON", owner, "USDT").toString(16).padStart(64, "0")] } };
    }
    this.unknown.push(`tron ${path} ${body.slice(0, 60)}`);
    return { json: {} };
  }

  #solana(body: string): { json: unknown } {
    const { id, method, params } = JSON.parse(body) as { id: number; method: string; params: unknown[] };
    const accounts = (method === "getMultipleAccounts" ? params[0] as string[] : []).map((address) => {
      const [held, token] = [this.#balance("SOLANA", address), this.#balance("SOLANA", address, "TOKEN")];
      return held || token ? { lamports: Number(held), owner: "11111111111111111111111111111111", data: token ? { parsed: { info: { tokenAmount: { amount: String(token) } } } } : ["", "base64"] } : null;
    });
    const results: Record<string, unknown> = { getBalance: { context: { slot: 1 }, value: 0 }, getMultipleAccounts: { context: { slot: 1 }, value: accounts }, getSignaturesForAddress: [], getLatestBlockhash: { context: { slot: 1 }, value: { blockhash: "1".repeat(32), lastValidBlockHeight: 1 } } };
    if (!(method in results)) this.unknown.push(`solana ${method}`);
    return { json: { jsonrpc: "2.0", id, result: results[method] ?? null } };
  }

  #service(url: URL, method: string, body: string): { status?: number; json: unknown } {
    const coin = (id: string): object => { const [ticker = "", network = ""] = id.split(":"); return { id, ticker, network, name: { btc: "Bitcoin", xmr: "Monero", sol: "Solana", usdt: "Tether", ltc: "Litecoin" }[ticker] ?? ticker, memo: false }; };
    const sold = ["sol:sol", "usdt:trx", "ltc:ltc"].map(coin);
    const coins = [...sold, ...["btc:btc", "xmr:xmr"].map(coin)];
    const forCards = this.cardPays === "exchange" ? coins : sold;
    const path = url.pathname;
    if (path === "/v1/ramp/status") return { json: this.away ? { buy: false, sell: false, swap: false, reason: "country" } : { buy: this.services.buy, sell: false, swap: this.services.swap } };
    if (path === "/v1/ramp/options") return { json: { fiats: [{ code: "USD", name: "US Dollar" }, { code: "EUR", name: "Euro" }], coins: forCards } };
    if (path === "/v1/ramp/quote") return Number(url.searchParams.get("amount")) < 10 ? { status: 400, json: { error: "Card purchases start at about 10 USD." } } : { json: { pay: url.searchParams.get("amount"), fiat: "USD", coin: coin(url.searchParams.get("to") ?? "sol:sol"), receive: "0.47", serviceFeePercent: this.cardPays === "exchange" ? "2" : "0", cardPageDiffers: this.cardPays === "exchange", min: "10", max: "15000" } };
    if (path === "/v1/ramp/purchases" && method === "POST") this.bought.push(JSON.parse(body) as { to: string; address: string });
    if (path === "/v1/ramp/purchases" && method === "POST") return { status: 201, json: { id: "pu_test1", checkoutUrl: "https://card-page.example/pay/1", receive: "0.47", status: "paying" } };
    if (this.forgotten && /^\/v1\/ramp\/(?:purchases|swaps)\/./.test(path)) return { status: 404, json: { error: "No purchase has that reference." } };
    if (path.startsWith("/v1/ramp/purchases/")) return { json: { id: "pu_test1", status: this.purchase, checkoutUrl: "https://card-page.example/pay/1", payoutTxid: this.purchase === "done" ? "ab".repeat(32) : null } };
    if (path === "/v1/ramp/swap/coins") return { json: { coins } };
    if (path === "/v1/ramp/swap/quote") return { json: { from: coin(url.searchParams.get("from") ?? ""), to: coin(url.searchParams.get("to") ?? ""), send: url.searchParams.get("amount"), receive: "5.123456789", serviceFeePercent: "1", min: "0.001", max: null } };
    const swapState = (send: string): object => ({ id: "sw_test1", status: this.swap, deposit: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq", depositMemo: null, send, receive: "5.123456789", from: "btc:btc", to: "xmr:xmr", payoutTxid: this.swap === "done" ? "f".repeat(64) : null });
    if (path === "/v1/ramp/swaps" && method === "POST") return { status: 201, json: swapState((JSON.parse(body) as { amount: string }).amount) };
    if (path.startsWith("/v1/ramp/swaps/")) return { json: swapState("0.1") };
    if (path === "/v1/card/quote") {
      const amount = Number(url.searchParams.get("amount"));
      const payer = url.searchParams.get("payer");
      if (amount < 2) return { status: 400, json: { error: "Card payments start at $2.00." } };
      const charge = payer === "c" ? Math.ceil((amount / 0.94) * 100) / 100 : amount;
      return { json: { amount: amount.toFixed(2), payer, charge: charge.toFixed(2), merchantReceives: (payer === "c" ? amount : Math.floor(amount * 94) / 100).toFixed(2), currency: "USD", payout: "USDC on Polygon", minimum: "2.00", methods: [{ id: "card", minimum: "2.00", available: true }, { id: "paypal", minimum: "5.00", available: true, email: false }], fees: [{ party: "Service fee", percent: "6", note: "Card processing and the site's fee, in one figure." }, { party: "Card provider", percent: "2-5", note: "Shown on its page." }], verification: "The card provider may ask the customer to verify their identity before paying: a photo ID or passport, a selfie or proof of address." } };
    }
    if (path === "/v1/card/sessions" && method === "POST") return { status: 201, json: { id: "cs_test1", checkoutUrl: "https://card-page.example/card/1", depositAddress: `0x${"12".repeat(20)}`, charge: "45.00", merchantReceives: "42.30", expiresAt: Date.now() + 86_400_000 } };
    if (path.startsWith("/v1/card/sessions/")) return { json: { id: "cs_test1", status: this.card, received: this.card === "paid" ? "45.00" : null, txid: this.card === "paid" ? `0x${"cd".repeat(32)}` : null } };
    if (path === "/v1/swap/coins") return { json: { coins: coins.filter((entry) => (entry as { id: string }).id !== "usdt:trx").map((entry) => ({ ...entry, minutes: null })), outputs: ["TRON:USDT", "ETHEREUM:USDT"] } };
    this.unknown.push(`service ${method} ${url.href}`);
    return { status: 404, json: { error: "unknown" } };
  }

  async install(context: BrowserContext): Promise<void> {
    await context.route((url) => url.pathname === "/api/prices", (route) => route.fulfill({ json: this.served === "fallback" ? { rates: { USDC: 1, USDT: 1 }, source: "fallback" } : { rates: { BTC: this.prices["bitcoin"], ETH: this.prices["ethereum"], BNB: this.prices["binancecoin"], SOL: this.prices["solana"], USDC: 1, USDT: 1, XMR: this.prices["monero"], TRX: this.prices["tron"], POL: this.prices["polygon-ecosystem-token"] }, source: "live" } }));
    await context.route((url) => !/^(?:localhost|127\.0\.0\.1|\w+\.localhost)$/.test(url.hostname), async (route: Route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers: HEAD });
      if (url.hostname === "card-page.example") return route.fulfill({ contentType: "text/html", body: "<title>Card page</title><h1>Card page</h1>" });
      if (this.down.has(url.hostname)) return route.abort("connectionrefused");
      if (this.waits && /sendRawTransaction/.test(request.postData() ?? "")) await this.waits;
      try {
        const { status = 200, json, text } = this.#answer(url, request.method(), request.postData() ?? "");
        return await route.fulfill({ status, headers: HEAD, contentType: json === undefined ? "text/plain" : "application/json", body: json === undefined ? text ?? "" : JSON.stringify(json) });
      } catch (error) {
        if (error instanceof LostAnswer) return route.abort("connectionreset");
        throw error;
      }
    });
  }
}
