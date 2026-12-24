import { sha256 } from "@noble/hashes/sha256";

const encoder = new TextEncoder();
const BATCH = 4_000;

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

export async function solveChallenge(challenge: string, difficulty: number, signal?: AbortSignal): Promise<string> {
  for (let start = 0; ; start += BATCH) {
    signal?.throwIfAborted();
    for (let index = start; index < start + BATCH; index += 1) {
      const nonce = index.toString(36);
      if (zeroBits(sha256(encoder.encode(`${challenge}:${nonce}`))) >= difficulty) return nonce;
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}
