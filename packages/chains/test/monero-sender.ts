import { ed25519 } from "@noble/curves/ed25519.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex, concatBytes, hexToBytes } from "@noble/hashes/utils.js";

import { readMoneroAddress } from "../src/monero.ts";

/* Writes the readable part of a Monero payment the way a sender's wallet does, so tests can pay without a wallet. It has no
   ring signature, so no real node would take it. */

const { Point } = ed25519;
const ORDER = Point.Fn.ORDER;
const H = Point.fromHex("8b655970153799af2aeadc9ff1add0ea6c7251d54154cfa92c173a0dd39c1f94");
const number = (bytes: Uint8Array): bigint => BigInt(`0x${bytesToHex(Uint8Array.from(bytes).reverse())}`);
const scalar = (value: bigint): Uint8Array => hexToBytes(value.toString(16).padStart(64, "0")).reverse();
const text = (value: string): Uint8Array => new TextEncoder().encode(value);
const toScalar = (...parts: Uint8Array[]): bigint => number(keccak_256(concatBytes(...parts))) % ORDER;

function varint(value: bigint): Uint8Array {
  const out: number[] = [];
  let rest = value;
  while (rest >= 128n) {
    out.push(Number(rest & 127n) | 128);
    rest >>= 7n;
  }
  return Uint8Array.from([...out, Number(rest)]);
}

export interface SentMonero {
  id: string;
  pruned: string;
  prunableHash: string;
  senderKey: string;
}

/** `claim` writes another amount than the one committed to. `seed` makes one payment different from the next. */
export function payMonero(address: string, amount: bigint, options: { claim?: bigint; unlock?: bigint; seed?: number } = {}): SentMonero {
  const to = readMoneroAddress(address)!;
  const r = toScalar(text(`sender ${options.seed ?? 1}`));
  const key = to.kind === "subaddress" ? Point.fromHex(to.spend).multiply(r) : Point.BASE.multiply(r);
  const shared = Point.fromHex(to.view).multiply(r).clearCofactor().toBytes();
  const secret = scalar(toScalar(shared, Uint8Array.of(0)));
  const pad = keccak_256(concatBytes(text("amount"), secret));
  const commitment = Point.BASE.multiply(toScalar(text("commitment_mask"), secret)).add(amount ? H.multiply(amount) : Point.ZERO);
  const extra = concatBytes(Uint8Array.of(1), key.toBytes());
  const prefix = concatBytes(
    Uint8Array.of(2), varint(options.unlock ?? 0n),
    Uint8Array.of(1, 2, 0, 1, 5), keccak_256(text(`image ${options.seed ?? 1}`)),
    Uint8Array.of(1, 0, 3), Point.BASE.multiply(number(secret)).add(Point.fromHex(to.spend)).toBytes(), keccak_256(concatBytes(text("view_tag"), shared, Uint8Array.of(0))).slice(0, 1),
    varint(BigInt(extra.length)), extra,
  );
  const base = concatBytes(Uint8Array.of(6), varint(30_000_000n), scalar(options.claim ?? amount).slice(0, 8).map((byte, index) => byte ^ pad[index]!), commitment.toBytes());
  const prunable = keccak_256(text("no signature"));
  return {
    id: bytesToHex(keccak_256(concatBytes(keccak_256(prefix), keccak_256(base), prunable))),
    pruned: bytesToHex(concatBytes(prefix, base)), prunableHash: bytesToHex(prunable), senderKey: bytesToHex(scalar(r)),
  };
}
