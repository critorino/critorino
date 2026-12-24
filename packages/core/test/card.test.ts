import assert from "node:assert/strict";
import { test } from "node:test";

import { serviceFeePercent, type CardQuote } from "../src/card.ts";
import { HOSTED_CARD_API, HOSTED_SWAP_API, serviceSetting, servedService } from "../src/services.ts";

test("every copy uses the hosted services unless its operator switches them off", () => {
  assert.equal(serviceSetting(undefined, HOSTED_CARD_API), HOSTED_CARD_API);
  assert.equal(serviceSetting("  ", HOSTED_SWAP_API), HOSTED_SWAP_API);
  assert.equal(serviceSetting("OFF", HOSTED_CARD_API), null);
  assert.equal(serviceSetting("https://card.example.com/", HOSTED_CARD_API), "https://card.example.com");
  assert.equal(serviceSetting("http://localhost:8788", HOSTED_CARD_API), "http://localhost:8788");
  assert.equal(serviceSetting("http://card.example.com", HOSTED_CARD_API), null);
  assert.equal(servedService(null), null);
  assert.equal(servedService("https://card.example.com"), "https://card.example.com");
});

test("the quote's service fee is read as one figure", () => {
  const quote = { fees: [{ party: "Service fee", percent: "6" }, { party: "Card provider", percent: "2-5" }] } as CardQuote;
  assert.equal(serviceFeePercent(quote), "6");
});

test("public code never names the card processor", async () => {
  const { spawnSync } = await import("node:child_process");
  const name = ["pay", "gate"].join("");
  const result = spawnSync("git", ["grep", "-il", name, "--", ".", ":!package-lock.json"], { encoding: "utf8", cwd: new URL("../../..", import.meta.url) });
  assert.equal(result.stdout.trim(), "", `files naming the processor:\n${result.stdout}`);
});
