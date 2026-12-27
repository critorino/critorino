import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import { solveChallenge } from "../src/lib/pow.ts";

const BITS = 7;

function firstAnswer(challenge: string): string {
  for (let index = 0; ; index += 1) {
    const nonce = index.toString(36);
    if (createHash("sha256").update(`${challenge}:${nonce}`).digest()[0]! < 2 ** (8 - BITS)) return nonce;
  }
}

test("the quick puzzle finds the same answer as hashing every text whole, whatever its length", async () => {
  for (let length = 0; length <= 200; length += 1) {
    const challenge = "aB9.é€-".repeat(40).slice(0, length);
    assert.equal(await solveChallenge(challenge, BITS), firstAnswer(challenge), `length ${length}`);
  }
});

test("the puzzle can be given up", async () => {
  await assert.rejects(solveChallenge("never", 256, AbortSignal.timeout(50)), { name: "TimeoutError" });
});
