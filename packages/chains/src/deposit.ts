import type { Network } from "@critorino/core/networks";

import { receivedWithReference } from "./solana.ts";

export type Fetcher = typeof fetch;

export interface DepositTarget {
  network: Network;
  address: string;
  token: string | null;
  reference?: string | null;
}

export interface DepositReading {
  total: bigint;
  unconfirmed: bigint;
  /** Time of the block the balance was read at, in seconds, when the network tells. */
  blockTime?: number;
}

const TIMEOUT_MS = 10_000;
const PRIVATE_INIT = ("document" in globalThis ? { credentials: "omit", referrerPolicy: "no-referrer" } : {}) as RequestInit;

async function getJson(fetcher: Fetcher, url: string, init: RequestInit = {}): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const response = await fetcher(url, { ...init, ...PRIVATE_INIT, signal: controller.signal });
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function rpc(fetcher: Fetcher, urls: readonly string[], method: string, params: unknown[]): Promise<string | null> {
  for (const url of urls) {
    const body = (await getJson(fetcher, url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    })) as { result?: unknown } | null;
    if (typeof body?.result === "string" && /^0x[0-9a-f]*$/i.test(body.result)) return body.result === "0x" ? "0x0" : body.result;
  }
  return null;
}

export async function readBalance(target: DepositTarget, fetcher: Fetcher = fetch): Promise<DepositReading | null> {
  const { network, address, token } = target;
  const base = network.rpcUrls[0]?.replace(/\/+$/, "");
  if (network.kind === "BITCOIN") {
    if (!base) return null;
    const body = (await getJson(fetcher, `${base}/api/address/${encodeURIComponent(address)}`)) as {
      chain_stats?: { funded_txo_sum?: number };
      mempool_stats?: { funded_txo_sum?: number };
    } | null;
    if (!body?.chain_stats) return null;
    const unconfirmed = BigInt(body.mempool_stats?.funded_txo_sum ?? 0);
    return { total: BigInt(body.chain_stats.funded_txo_sum ?? 0) + unconfirmed, unconfirmed };
  }
  if (network.kind === "TRON") {
    if (!base) return null;
    const body = (await getJson(fetcher, `${base}/v1/accounts/${encodeURIComponent(address)}`)) as {
      success?: boolean;
      data?: { balance?: number; trc20?: Record<string, string>[] }[];
    } | null;
    if (!body?.success || !Array.isArray(body.data)) return null;
    const account = body.data[0];
    if (!account) return { total: 0n, unconfirmed: 0n };
    if (!token) return { total: BigInt(account.balance ?? 0), unconfirmed: 0n };
    const entry = (account.trc20 ?? []).find((item) => token in item);
    return { total: BigInt(entry?.[token] ?? "0"), unconfirmed: 0n };
  }
  // Neither can be read from the address alone: Solana needs the link's reference, Monero its owner's view key.
  if (network.kind === "SOLANA" || network.kind === "MONERO") return null;
  const result = token
    ? await rpc(fetcher, network.rpcUrls, "eth_call", [{ to: token, data: `0x70a08231${address.replace(/^0x/, "").toLowerCase().padStart(64, "0")}` }, "latest"])
    : await rpc(fetcher, network.rpcUrls, "eth_getBalance", [address, "latest"]);
  return result === null ? null : { total: BigInt(result), unconfirmed: 0n };
}

export async function readReferenced(target: DepositTarget, seen: Map<string, bigint>, fetcher: Fetcher = fetch): Promise<DepositReading | null> {
  if (!target.reference) return null;
  try {
    const total = await receivedWithReference({ urls: target.network.rpcUrls, reference: target.reference, recipient: target.address, mint: target.token, seen, fetcher });
    return { total, unconfirmed: 0n };
  } catch {
    return null;
  }
}

export function usesReference(target: DepositTarget): boolean {
  return target.network.kind === "SOLANA" && Boolean(target.reference);
}

export interface BalanceTrack {
  baseline: bigint | null;
  dip: { total: bigint; at: number } | null;
}

export const DIP_MS = 150_000;

/**
 * Follows a balance from its first reading. A lower balance is either money moved out or a node
 * that lags behind, so the baseline only comes down once the balance has stayed lower.
 */
export function trackBalance(track: BalanceTrack, reading: DepositReading, now: number): BalanceTrack & { arrived: bigint | null } {
  const { baseline, dip } = track;
  if (baseline === null) return { baseline: reading.total, dip: null, arrived: null };
  if (reading.total >= baseline) return { baseline, dip: null, arrived: reading.total - baseline };
  if (!dip) return { baseline, dip: { total: reading.total, at: now }, arrived: null };
  const lowest = reading.total < dip.total ? reading.total : dip.total;
  if (now - dip.at < DIP_MS) return { baseline, dip: { total: lowest, at: dip.at }, arrived: null };
  return { baseline: lowest, dip: null, arrived: reading.total - lowest };
}

const MULTICALL = "0xcA11bde05977b3631167028862bE2a173976CA11";
const AGGREGATE = "0x82ad56cb";
const BLOCK_TIME = "0x0f28c97d";
const NATIVE_BALANCE = "0x4d2301cc";
const TOKEN_BALANCE = "0x70a08231";
const MAX_LAG_SECONDS = 120;
export const BALANCES_PER_CALL = 100;

const word = (value: string | number): string => (typeof value === "number" ? value.toString(16) : value.replace(/^0x/, "").toLowerCase()).padStart(64, "0");

function encodeCalls(calls: readonly { to: string; data: string }[]): string {
  const tails = calls.map(({ to, data }) => {
    const bytes = data.slice(2);
    return word(to) + word(1) + word(0x60) + word(bytes.length / 2) + bytes.padEnd(Math.ceil(bytes.length / 64) * 64, "0");
  });
  let offset = calls.length * 32;
  const heads = tails.map((tail) => {
    const head = word(offset);
    offset += tail.length / 2;
    return head;
  });
  return `${AGGREGATE}${word(0x20)}${word(calls.length)}${heads.join("")}${tails.join("")}`;
}

function decodeNumbers(result: string, count: number): (bigint | null)[] | null {
  const hex = result.slice(2);
  const at = (byte: number): bigint | null => {
    const text = hex.slice(byte * 2, byte * 2 + 64);
    return text.length === 64 ? BigInt(`0x${text}`) : null;
  };
  if (at(0) !== 32n || at(32) !== BigInt(count)) return null;
  return Array.from({ length: count }, (_, index) => {
    const start = at(64 + index * 32);
    if (start === null) return null;
    const tuple = 64 + Number(start);
    return at(tuple) === 1n && at(tuple + 64) === 32n ? at(tuple + 96) : null;
  });
}

/** Public services stall now and then. One that takes this long keeps its chance, and the next is asked as well. */
const PATIENCE_MS = 600;

/** The first usable answer: each service is asked when the one before fails or is slow. */
export async function firstAnswer<T>(urls: readonly string[], ask: (url: string) => Promise<T | null>, patience = PATIENCE_MS): Promise<T | null> {
  return new Promise((done) => {
    let next = 0;
    let open = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = (): void => {
      clearTimeout(timer);
      const url = urls[next];
      if (url === undefined) return;
      next += 1;
      open += 1;
      if (next < urls.length) timer = setTimeout(start, patience);
      void ask(url).catch(() => null).then((answer) => {
        open -= 1;
        if (answer !== null) { clearTimeout(timer); next = urls.length; done(answer); }
        else if (next < urls.length) start();
        else if (!open) done(null);
      });
    };
    if (urls.length) start();
    else done(null);
  });
}

/** Reads many balances on one network: a single request per 100 on EVM networks, one each elsewhere. */
export async function readBalances(network: Network, targets: readonly Pick<DepositTarget, "address" | "token">[], fetcher: Fetcher = fetch, now = Date.now()): Promise<(DepositReading | null)[]> {
  if (network.kind !== "EVM") return Promise.all(targets.map(({ address, token }) => readBalance({ network, address, token }, fetcher)));
  const chunks: (typeof targets)[] = [];
  for (let start = 0; start < targets.length; start += BALANCES_PER_CALL) chunks.push(targets.slice(start, start + BALANCES_PER_CALL));
  const read = await Promise.all(chunks.map(async (chunk) => {
    const data = encodeCalls([
      { to: MULTICALL, data: BLOCK_TIME },
      ...chunk.map(({ address, token }) => (token ? { to: token, data: TOKEN_BALANCE + word(address) } : { to: MULTICALL, data: NATIVE_BALANCE + word(address) })),
    ]);
    const ask = async (url: string): Promise<(DepositReading | null)[] | null> => {
      const result = await rpc(fetcher, [url], "eth_call", [{ to: MULTICALL, data }, "latest"]);
      const numbers = result ? decodeNumbers(result, chunk.length + 1) : null;
      const blockTime = numbers?.[0];
      if (!numbers || blockTime == null || now / 1000 - Number(blockTime) > MAX_LAG_SECONDS) return null;
      return numbers.slice(1).map((total) => (total === null ? null : { total, unconfirmed: 0n, blockTime: Number(blockTime) }));
    };
    const answer = await firstAnswer(network.rpcUrls, ask);
    if (answer) return answer;
    return chunk.map(() => null);
  }));
  return read.flat();
}
