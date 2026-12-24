import assert from "node:assert/strict";
import { test } from "node:test";

import { helpLink, HOSTED_SWAP_API } from "../src/services.ts";

test("help links go to our support with the reference, and only for payments our service handled", () => {
  assert.equal(helpLink(HOSTED_SWAP_API, HOSTED_SWAP_API, "conversion", "abc123", false), "https://critorino.com/support#topic=conversion&reference=abc123");
  assert.equal(helpLink(HOSTED_SWAP_API, HOSTED_SWAP_API, "conversion", "abc123", true), "https://critorino.com/es/support#topic=conversion&reference=abc123");
  assert.equal(helpLink("https://swap.someone-else.com", HOSTED_SWAP_API, "conversion", "abc123", false), null);
});
