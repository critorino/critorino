import assert from "node:assert/strict";
import { test } from "node:test";

import { PRICE_IDS } from "../src/networks.ts";
import { fetchRates } from "../src/prices.ts";

const NOW = 1_800_000_000_000;
const first = (skip: string[] = []) => Object.fromEntries(Object.values(PRICE_IDS).filter((id) => !skip.includes(id)).map((id) => [id, { usd: 2 }]));
const second = (age = 0) => ({ coins: Object.fromEntries(Object.values(PRICE_IDS).map((id) => [`coingecko:${id}`, { price: 3, timestamp: NOW / 1000 - age }])) });

function services(answers: { main: () => Response; backup: () => Response }) {
  const asked: string[] = [];
  return { asked, fetcher: async (url: string) => { asked.push(new URL(url).hostname); return new URL(url).hostname === "api.coingecko.com" ? answers.main() : answers.backup(); } };
}

test("one request is enough while the first service knows every coin", async () => {
  const { asked, fetcher } = services({ main: () => Response.json(first()), backup: () => Response.json(second()) });
  const rates = await fetchRates(fetcher, NOW);
  assert.deepEqual(Object.keys(rates).sort(), Object.keys(PRICE_IDS).sort());
  assert.deepEqual(asked, ["api.coingecko.com"]);
});

test("the second service takes over when the first refuses, fails or lacks a coin", async () => {
  for (const main of [() => new Response("slow down", { status: 429 }), () => { throw new Error("offline"); }, () => new Response("<html>"), () => Response.json({ bitcoin: { usd: 0 } })]) {
    const rates = await fetchRates(services({ main, backup: () => Response.json(second()) }).fetcher, NOW);
    assert.deepEqual([rates["BTC"], rates["XMR"]], [3, 3]);
  }
  const mixed = await fetchRates(services({ main: () => Response.json(first(["monero"])), backup: () => Response.json(second()) }).fetcher, NOW);
  assert.deepEqual([mixed["BTC"], mixed["XMR"]], [2, 3]);
});

test("an old price is not a price", async () => {
  const { fetcher } = services({ main: () => new Response("no", { status: 500 }), backup: () => Response.json(second(3600)) });
  assert.deepEqual(await fetchRates(fetcher, NOW), {});
});
