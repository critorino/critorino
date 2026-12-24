import { moneroReader, type MoneroWatch } from "./monero.ts";
import { moneroHeight, moneroTransaction, scanMonero, waitingMonero, type MoneroNodes, type SeenPayment } from "./monero-node.ts";

/* Following payment requests in Monero. Only the blocks since the oldest open request are read, so it takes seconds and not the
   days that reading the whole chain would. */

/** A payment as it is remembered, with its numbers as text. */
export interface MoneroReceived {
  index: number;
  amount: string;
  id: string;
  key: string;
  /** The block number or time it is locked until. "0" for a normal payment. */
  unlock: string;
  height: number | null;
  at: number;
}

export interface MoneroProgress {
  /** Blocks from here to `next` have been read. */
  from: number;
  next: number;
  /** Blocks still to read. Ask again to go on. */
  left: number;
  payments: MoneroReceived[];
}

/** A request that may still be paid, and when it was made. */
export interface MoneroRequest {
  index: number;
  createdAt: number;
}

const BLOCK_MS = 120_000;
/** A block this deep is not undone. Until then a payment is asked about again. */
const DEEP = 10;
const FORGET_MS = 24 * 3_600_000;

/** A block from before this moment. Blocks come every two minutes on average and not by the clock, so it goes back further. */
export function blockBefore(height: number, moment: number, now: number): number {
  const passed = Math.max(0, now - moment) / BLOCK_MS;
  return Math.max(1, Math.floor(height - passed - 3 * Math.sqrt(passed) - 10));
}

const remember = ({ amount, unlock, ...rest }: SeenPayment): MoneroReceived => ({ ...rest, amount: String(amount), unlock: String(unlock) });

export async function followMonero(options: {
  nodes: MoneroNodes;
  watch: MoneroWatch;
  requests: readonly MoneroRequest[];
  before: MoneroProgress | null;
  /** Transactions waiting for a block that were already looked at. */
  known: Set<string>;
  /** Blocks to read before answering, so that whoever asks can keep what was found so far. */
  most?: number;
  now?: number;
  onProgress?: (blocksLeft: number) => void;
}): Promise<MoneroProgress> {
  const { nodes, watch, requests, before, known, most, now = Date.now(), onProgress } = options;
  if (!requests.length) return before ?? { from: 0, next: 0, left: 0, payments: [] };
  const height = await moneroHeight(nodes);
  const oldest = blockBefore(height, Math.min(...requests.map(({ createdAt }) => createdAt)), now);
  const goesOn = before !== null && before.next > 0 && before.from <= oldest;
  const from = goesOn ? Math.max(before.next, oldest) : oldest;
  const reader = moneroReader(watch, requests.map(({ index }) => index));

  const kept: MoneroReceived[] = [];
  for (const payment of before?.payments ?? []) {
    if (payment.height !== null && payment.height <= height - DEEP) {
      kept.push(payment);
      continue;
    }
    const again = await moneroTransaction(nodes, payment.id);
    if (again) kept.push({ ...payment, height: again.height });
    else if (now - payment.at < FORGET_MS) kept.push({ ...payment, height: null });
  }

  const scan = await scanMonero({ nodes, reader, from, height, ...(most ? { most } : {}), ...(onProgress ? { onProgress } : {}) });
  const left = height - scan.next;
  const waiting = left > 0 ? [] : await waitingMonero({ nodes, reader, known, now });
  // The same one-time key can be paid twice and spent once, so the first one seen is the only one that counts.
  const byKey = new Map(kept.map((payment) => [payment.key, payment]));
  for (const payment of [...scan.payments, ...waiting].map(remember)) {
    const known = byKey.get(payment.key);
    if (!known) byKey.set(payment.key, payment);
    else if (known.id === payment.id && known.height === null) byKey.set(payment.key, { ...known, height: payment.height, at: payment.at });
  }
  return { from: goesOn && before.next >= oldest ? before.from : from, next: scan.next, left, payments: [...byKey.values()] };
}

/** Whether the money can move. A sender can lock it for years, which is not a payment. */
export const isUsable = (payment: Pick<MoneroReceived, "unlock">): boolean => payment.unlock === "0";
