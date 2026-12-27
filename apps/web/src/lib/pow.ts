import { sha256 } from "@noble/hashes/sha256";

const encoder = new TextEncoder();
const BATCH = 40_000;

function zeroBits(bytes: Uint8Array): number {
  let bits = 0;
  for (const byte of bytes) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

const PRIMES = Array.from({ length: 312 }, (_, n) => n).filter((n) => n > 1 && !Array.from({ length: n }, (_, d) => d).some((d) => d > 1 && n % d === 0));
const fraction = (value: number): number => ((value % 1) * 2 ** 32) | 0;
const START = Int32Array.from(PRIMES.slice(0, 8), (prime) => fraction(Math.sqrt(prime)));
const ROUNDS = Int32Array.from(PRIMES.slice(0, 64), (prime) => fraction(Math.cbrt(prime)));
const words = new Int32Array(64);

/** One block of SHA-256, whose 16 words are already in `words`. */
function mix(from: Int32Array, into: Int32Array): void {
  for (let t = 16; t < 64; t += 1) {
    const x = words[t - 15]!;
    const y = words[t - 2]!;
    words[t] = (words[t - 16]! + words[t - 7]! + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0;
  }
  let a = from[0]!, b = from[1]!, c = from[2]!, d = from[3]!, e = from[4]!, f = from[5]!, g = from[6]!, h = from[7]!;
  for (let t = 0; t < 64; t += 1) {
    const one = (h + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + ROUNDS[t]! + words[t]!) | 0;
    const two = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
    h = g; g = f; f = e; e = (d + one) | 0; d = c; c = b; b = a; a = (one + two) | 0;
  }
  into[0] = from[0]! + a; into[1] = from[1]! + b; into[2] = from[2]! + c; into[3] = from[3]! + d;
  into[4] = from[4]! + e; into[5] = from[5]! + f; into[6] = from[6]! + g; into[7] = from[7]! + h;
}

/**
 * Finds the number that opens the puzzle. Only the end of the text changes, so its first blocks are hashed once and each
 * try costs one block: about ten times faster than hashing it whole, which a phone feels. The result is checked with the library.
 */
export async function solveChallenge(challenge: string, difficulty: number, signal?: AbortSignal): Promise<string> {
  const text = encoder.encode(`${challenge}:`);
  const whole = text.length - (text.length % 64);
  const known = START.slice();
  for (let at = 0; at < whole; at += 64) {
    const block = new DataView(text.buffer, text.byteOffset + at, 64);
    for (let t = 0; t < 16; t += 1) words[t] = block.getInt32(t * 4);
    mix(known, known);
  }
  const rest = text.subarray(whole);
  const tail = new Uint8Array(128);
  const view = new DataView(tail.buffer);
  const state = new Int32Array(8);
  for (let start = 0; ; start += BATCH) {
    signal?.throwIfAborted();
    for (let index = start; index < start + BATCH; index += 1) {
      const nonce = index.toString(36);
      const length = rest.length + nonce.length;
      const blocks = length + 9 > 64 ? 2 : 1;
      tail.fill(0);
      tail.set(rest);
      for (let at = 0; at < nonce.length; at += 1) tail[rest.length + at] = nonce.charCodeAt(at);
      tail[length] = 0x80;
      view.setUint32(blocks * 64 - 4, (whole + length) * 8);
      state.set(known);
      for (let block = 0; block < blocks; block += 1) {
        for (let t = 0; t < 16; t += 1) words[t] = view.getInt32(block * 64 + t * 4);
        mix(state, state);
      }
      if (Math.clz32(state[0]!) >= Math.min(difficulty, 32) && zeroBits(sha256(encoder.encode(`${challenge}:${nonce}`))) >= difficulty) return nonce;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
