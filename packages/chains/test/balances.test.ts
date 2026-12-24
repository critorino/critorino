import assert from "node:assert/strict";
import { test } from "node:test";

import { Interface, toBeHex, zeroPadValue } from "ethers";

import { deriveAddresses, publicKeysFromMnemonic } from "../src/keys.ts";
import { associatedTokenAddress, deriveSolanaAddresses, readSolanaBalances, tokenAccountsOf } from "../src/solana.ts";
import { readTronBalances, tronClient } from "../src/tron.ts";

const PHRASE = "test test test test test test test test test test test junk";
const [USDC, USDT] = ["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"];
const MANY = new Interface(["function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[] returnData)", "function getEthBalance(address addr) view returns (uint256)", "function balanceOf(address owner) view returns (uint256)"]);

test("Solana reads twenty wallets with their tokens in six questions, and never asks who owns what", async () => {
  const owners = deriveSolanaAddresses(PHRASE, 0, 20).map(({ address }) => address);
  const held = new Map<string, object>([
    [owners[3]!, { lamports: 1_500_000_000, owner: "1".repeat(32), data: ["", "base64"] }],
    [associatedTokenAddress(owners[3]!, USDC), { lamports: 2_039_280, owner: "Token", data: { parsed: { info: { tokenAmount: { amount: "45000000" } } } } }],
    [associatedTokenAddress(owners[19]!, USDT), { lamports: 2_039_280, owner: "Token", data: { parsed: { info: { tokenAmount: { amount: "7" } } } } }],
  ]);
  const asked: string[][] = [];
  const fetcher = (async (_: unknown, init?: RequestInit) => {
    const { method, params } = JSON.parse(String(init?.body)) as { method: string; params: [string[]] };
    assert.equal(method, "getMultipleAccounts");
    assert.ok(params[0].length <= 10, "the free service answers for ten at most");
    asked.push(params[0]);
    return Response.json({ result: { value: params[0].map((address) => held.get(address) ?? null) } });
  }) as typeof fetch;
  const read = await readSolanaBalances(["https://solana.test"], owners, { USDC, USDT }, fetcher);
  assert.equal(asked.length, 6);
  assert.deepEqual([read[3], read[19], read[0]], [{ SOL: 1_500_000_000n, USDC: 45_000_000n, USDT: 0n }, { SOL: 0n, USDC: 0n, USDT: 7n }, { SOL: 0n, USDC: 0n, USDT: 0n }]);
  assert.deepEqual((await tokenAccountsOf(["https://solana.test"], owners[3]!, USDC, fetcher)).map(({ pubkey }) => pubkey), [associatedTokenAddress(owners[3]!, USDC)]);

  const short = (async () => Response.json({ result: { value: [null] } })) as typeof fetch;
  await assert.rejects(readSolanaBalances(["https://solana.test"], owners, { USDC }, short), /other accounts/, "an answer about fewer accounts is not taken as empty wallets");
});

test("TRON reads many wallets with one question, and one by one where it cannot", async () => {
  const contract = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";
  const owners = deriveAddresses("TRON", publicKeysFromMnemonic(PHRASE).tronXpub, 0, 20).map(({ address }) => address);
  let calls = 0;
  const together = (async (_: unknown, init?: RequestInit) => {
    calls += 1;
    const { function_selector: name, parameter } = JSON.parse(String(init?.body)) as Record<string, string>;
    assert.equal(name, "aggregate3((address,bool,bytes)[])");
    const [list] = MANY.decodeFunctionData("aggregate3", `${MANY.getFunction("aggregate3")!.selector}${parameter}`) as unknown as [{ callData: string }[]];
    assert.equal(list.length, 40);
    return Response.json({ constant_result: [MANY.encodeFunctionResult("aggregate3", [list.map((_call, at) => [true, zeroPadValue(toBeHex(at), 32)])]).slice(2)] });
  }) as typeof fetch;
  const read = await readTronBalances(tronClient(["https://tron.test"], together), owners, { USDT: contract });
  assert.deepEqual([calls, read.length, read[5]], [1, 20, { TRX: 10n, USDT: 11n }]);

  const alone = (async (url: unknown) => Response.json(String(url).endsWith("getaccount") ? { address: "41", balance: 9 } : { constant_result: calls++ === 1 ? [] : ["05"] })) as typeof fetch;
  assert.deepEqual(await readTronBalances(tronClient(["https://tron.test"], alone), owners.slice(0, 2), { USDT: contract }), [{ TRX: 9n, USDT: 5n }, { TRX: 9n, USDT: 5n }]);
});
