// From no key to a paid order. Nothing to install and no account: node first-payment.ts (Node 22.18 or newer, Bun or Deno)
import { createHash } from "node:crypto";

const API = `${process.env["CRITORINO_API"] ?? "https://api.critorino.com"}/api/v1`;

async function critorino(path: string, key = "", body?: object, once = "") {
  const answer = await fetch(`${API}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }), ...(once && { "idempotency-key": once }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const said = await answer.json();
  if (!answer.ok) throw new Error(`${said.error.message} ${said.error.hint ?? ""}`);
  return said;
}

// 1. A key costs your computer a few seconds of work instead of a sign-up. Keep it: it is shown once.
const { challenge, difficulty } = await critorino("keys/challenge");
let nonce = 0;
while (Number(`0x${createHash("sha256").update(`${challenge}:${nonce}`).digest("hex").slice(0, 8)}`) >= 2 ** (32 - difficulty)) nonce += 1;
const { apiKey } = await critorino("keys", "", { mode: "test", challenge, nonce: String(nonce) });
console.log("Your practice key:", apiKey);

// 2. Ask for the money. Put your own address here: that is where it goes.
const payment = await critorino("payments", apiKey, {
  reference: "ORDER-1042",
  amount: "25.00",
  accept: [{ network: "BASE", coin: "USDC", address: "0x927FcC1d1860E22448E7031cd74D47695178eADA" }],
}, "order-1042");
console.log("Send your customer here:", payment.checkoutUrl);

// 3. With a practice key you can play the customer.
await critorino(`payments/${payment.id}/simulate`, apiKey, { as: "paid" });

// 4. Has it been paid? In your app a webhook tells you, so there is no need to keep asking.
const { status } = await critorino(`payments/${payment.id}`, apiKey);
console.log("Status:", status);
