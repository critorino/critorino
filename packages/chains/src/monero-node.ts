import { readMoneroTransaction, type MoneroPayment, type MoneroReader, type MoneroTransaction } from "./monero.ts";
import { ChainReadError, type Fetch } from "./types.ts";

/* Reading Monero from public nodes. A node is told which blocks to send, never whose they are, so it cannot tell what is being
   looked for. Each transaction is checked against its own id, and a payment counts once a second node has it in a block too. */

export interface MoneroNodes {
  urls: readonly string[];
  fetcher?: Fetch;
}

export interface SeenPayment extends MoneroPayment {
  /** The block it is in, or null while it waits for one. */
  height: number | null;
  at: number;
}

export interface MoneroScan {
  payments: SeenPayment[];
  /** The first block not looked at yet. */
  next: number;
}

const TIMEOUT_MS = 15_000;
const BLOCKS_AT_ONCE = 6;
/** What public nodes hand out in one answer. */
const TRANSACTIONS_AT_ONCE = 100;
/** Long enough for the screen to answer between two transactions. */
const PAUSE_EVERY = 12;

type Answer = Record<string, unknown>;

async function ask(url: string, path: string, body: Answer, fetcher: Fetch): Promise<Answer> {
  const response = await fetcher(`${url.replace(/\/+$/, "")}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new ChainReadError(`${new URL(url).host} returned ${response.status}`);
  const answer = (await response.json()) as Answer;
  const status = answer["status"] ?? (answer["result"] as Answer | undefined)?.["status"];
  if (status !== "OK") throw new ChainReadError(`${new URL(url).host} answered ${JSON.stringify(status ?? answer["error"] ?? "nothing")}`);
  return answer;
}

/** Tries each node in turn with something that has to work as a whole. */
async function first<T>({ urls, fetcher = (input, init) => fetch(input, init) }: MoneroNodes, work: (call: (path: string, body: Answer) => Promise<Answer>, url: string) => Promise<T>): Promise<{ value: T; url: string }> {
  let last = "no Monero node is configured";
  for (const url of urls) {
    try {
      return { value: await work((path, body) => ask(url, path, body, fetcher), url), url };
    } catch (error) {
      if ((error as Error).name === "MoneroError") throw error;
      last = (error as Error).message;
    }
  }
  throw new ChainReadError(`Monero could not be read: ${last}`);
}

/** How many blocks there are, which is also the number of the next one. */
export async function moneroHeight(nodes: MoneroNodes): Promise<number> {
  const { value } = await first(nodes, async (call) => {
    const height = (await call("/get_height", {}))["height"];
    if (typeof height !== "number" || !Number.isSafeInteger(height) || height < 1) throw new ChainReadError("a node gave no height");
    return height;
  });
  return value;
}

interface Raw {
  tx_hash?: string;
  pruned_as_hex?: string;
  prunable_hash?: string;
  in_pool?: boolean;
  block_height?: number;
}

type Call = (path: string, body: Answer) => Promise<Answer>;

async function transactions(call: Call, ids: readonly string[]): Promise<Map<string, { read: MoneroTransaction | null; raw: Raw }>> {
  const out = new Map<string, { read: MoneroTransaction | null; raw: Raw }>();
  for (let at = 0; at < ids.length; at += TRANSACTIONS_AT_ONCE) {
    const answer = await call("/get_transactions", { txs_hashes: ids.slice(at, at + TRANSACTIONS_AT_ONCE), prune: true });
    for (const raw of (answer["txs"] ?? []) as Raw[]) {
      if (!raw.tx_hash || !raw.pruned_as_hex) continue;
      const read = readMoneroTransaction(raw.pruned_as_hex, raw.prunable_hash ?? "");
      if (read && read.id !== raw.tx_hash) throw new ChainReadError("a node changed a transaction");
      out.set(raw.tx_hash, { read, raw });
    }
  }
  return out;
}

const pause = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

async function look(reader: MoneroReader, found: Iterable<{ read: MoneroTransaction | null }>): Promise<MoneroPayment[]> {
  const payments: MoneroPayment[] = [];
  let since = 0;
  for (const { read } of found) {
    if (read) payments.push(...reader.read(read));
    since += 1;
    if (since % PAUSE_EVERY === 0) await pause();
  }
  return payments;
}

interface BlockAnswer {
  tx_hashes?: string[];
  block_header?: { timestamp?: number; height?: number };
}

async function readBlock(nodes: MoneroNodes, reader: MoneroReader, height: number): Promise<SeenPayment[]> {
  const { value, url } = await first(nodes, async (call) => {
    const block = (await call("/json_rpc", { jsonrpc: "2.0", id: "0", method: "get_block", params: { height } }))["result"] as BlockAnswer;
    if (block.block_header?.height !== height) throw new ChainReadError("a node sent another block");
    const ids = block.tx_hashes ?? [];
    const found = await transactions(call, ids);
    if (ids.some((id) => !found.has(id))) throw new ChainReadError("a node left out part of a block");
    return { found, at: (block.block_header.timestamp ?? 0) * 1000 };
  });
  const payments = await look(reader, value.found.values());
  if (!payments.length) return [];
  const agreed = await inBlock(nodes, [...new Set(payments.map(({ id }) => id))], url);
  return payments.map((payment) => ({ ...payment, height: agreed.has(payment.id) ? height : null, at: value.at }));
}

/** Which of these a second node also has in a block. One node alone could make a payment up. */
async function inBlock(nodes: MoneroNodes, ids: string[], source: string): Promise<Set<string>> {
  const others = nodes.urls.filter((url) => url !== source);
  if (!others.length) return new Set(ids);
  const agreed = new Set<string>();
  // One that is broken or behind does not decide: the next is asked about what is left.
  for (const url of others) {
    const left = ids.filter((id) => !agreed.has(id));
    if (!left.length) break;
    const found = await first({ ...nodes, urls: [url] }, (call) => transactions(call, left)).catch(() => null);
    for (const [id, { raw }] of found?.value ?? []) if (raw.in_pool === false && typeof raw.block_height === "number") agreed.add(id);
  }
  return agreed;
}

/** Looks for payments in the blocks from one number up to `height`, `most` at a time. Goes on later from `next`. */
export async function scanMonero(options: { nodes: MoneroNodes; reader: MoneroReader; from: number; height: number; most?: number; onProgress?: (left: number) => void }): Promise<MoneroScan> {
  const { nodes, reader, from, height, most = Infinity, onProgress = () => {} } = options;
  const payments: SeenPayment[] = [];
  let next = Math.min(from, height);
  const end = Math.min(height, next + most);
  while (next < end) {
    onProgress(height - next);
    const batch = Array.from({ length: Math.min(BLOCKS_AT_ONCE, end - next) }, (_, offset) => next + offset);
    const read = await Promise.all(batch.map((number) => readBlock(nodes, reader, number)));
    payments.push(...read.flat());
    next += batch.length;
  }
  return { payments, next };
}

/** Payments sent and not in a block yet. `known` holds what was already looked at, so each is read once. */
export async function waitingMonero(options: { nodes: MoneroNodes; reader: MoneroReader; known: Set<string>; now?: number }): Promise<SeenPayment[]> {
  const { nodes, reader, known, now = Date.now() } = options;
  const { value } = await first(nodes, async (call) => {
    const all = ((await call("/get_transaction_pool_hashes", {}))["tx_hashes"] ?? []) as string[];
    const fresh = all.filter((id) => !known.has(id));
    return { all, found: await transactions(call, fresh) };
  });
  const payments = await look(reader, value.found.values());
  for (const id of value.found.keys()) known.add(id);
  return payments.map((payment) => ({ ...payment, height: null, at: now }));
}

/** One transaction by its id, and its block once two nodes have it there. Null when no node knows it. */
export async function moneroTransaction(nodes: MoneroNodes, id: string): Promise<{ transaction: MoneroTransaction; height: number | null } | null> {
  const wanted = id.trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(wanted)) return null;
  const { value, url } = await first(nodes, async (call) => (await transactions(call, [wanted])).get(wanted) ?? null);
  if (!value?.read) return null;
  const height = value.raw.in_pool === false && typeof value.raw.block_height === "number" ? value.raw.block_height : null;
  return { transaction: value.read, height: height !== null && (await inBlock(nodes, [wanted], url)).has(wanted) ? height : null };
}
