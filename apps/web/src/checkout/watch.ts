import { readBalance, readReferenced, trackBalance, usesReference, type BalanceTrack, type DepositTarget } from "@critorino/chains/deposit";

import { poll } from "../lib/poll.ts";

export interface WatchTarget extends DepositTarget {
  /** What the address held when the payment began, or null to take the first reading for it. */
  baseline: bigint | null;
}

export interface WatchReading {
  arrived: bigint;
  confirmed: bigint;
}

export interface WatchEvents {
  onReading: (reading: WatchReading) => void;
  onBaseline: (baseline: bigint) => void;
  onSilence: (silence: Silence) => void;
}

/** The network does not answer: before the first reading a payment could not even be noticed. */
export type Silence = "start" | "later" | null;

const INTERVAL_MS = 15_000;
const SILENT_AFTER = 2;

export function watchDeposit(target: WatchTarget, { onReading, onBaseline, onSilence }: WatchEvents): () => void {
  const referenced = usesReference(target);
  const seen = new Map<string, bigint>();
  let track: BalanceTrack = { baseline: referenced ? 0n : target.baseline, dip: null };
  let stopped = false;
  let misses = 0;
  const stop = poll(async () => {
    const reading = referenced ? await readReferenced(target, seen) : await readBalance(target);
    if (stopped) return true;
    if (reading === null) {
      misses += 1;
      if (misses === SILENT_AFTER) onSilence(track.baseline === null ? "start" : "later");
      return false;
    }
    if (misses >= SILENT_AFTER) onSilence(null);
    misses = 0;
    const next = trackBalance(track, reading, Date.now());
    track = next;
    if (next.baseline !== null) onBaseline(next.baseline);
    if (next.arrived === null) return false;
    const waiting = reading.unconfirmed < next.arrived ? reading.unconfirmed : next.arrived;
    onReading({ arrived: next.arrived, confirmed: next.arrived - waiting });
    return stopped;
  }, () => INTERVAL_MS);
  return () => {
    stopped = true;
    stop();
  };
}
