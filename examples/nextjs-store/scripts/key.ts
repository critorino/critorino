// A key for this store, without an account. Your computer works a few seconds for it.
//
//   npm run key                                a practice key, saved in .env.local
//   npm run key -- https://my-store.example    a live key for your published store, shown once
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";

const API = `${process.env["CRITORINO_API"] ?? "https://api.critorino.com"}/api/v1`;
const FILE = ".env.local";
const site = process.argv[2];

async function ask(path: string, options: { method?: string; key?: string; body?: object } = {}) {
  const response = await fetch(`${API}/${path}`, {
    method: options.method ?? "GET",
    headers: { "content-type": "application/json", ...(options.key ? { authorization: `Bearer ${options.key}` } : {}) },
    ...(options.body ? { body: JSON.stringify(options.body) } : {}),
  });
  const said = await response.json();
  if (!response.ok) throw new Error(`${said.error?.message} ${said.error?.hint ?? ""}`);
  return said;
}

if (site && !/^https:\/\/[^/]+$/.test(site)) throw new Error("Give the address of your store like this: https://my-store.example");
if (!site && existsSync(FILE) && /^CRITORINO_KEY=./m.test(readFileSync(FILE, "utf8"))) throw new Error(`${FILE} already has a key. Delete that line to get another one.`);

const { challenge, difficulty } = await ask("keys/challenge");
let nonce = 0;
while (Number(`0x${createHash("sha256").update(`${challenge}:${nonce}`).digest("hex").slice(0, 8)}`) >= 2 ** (32 - difficulty)) nonce += 1;
const { apiKey } = await ask("keys", { method: "POST", body: { mode: site ? "live" : "test", challenge, nonce: String(nonce) } });

if (site) {
  const { webhookSecret } = await ask("merchant", { method: "PATCH", key: apiKey, body: { webhookUrl: `${site}/api/critorino` } });
  console.log(`Save these two where your store is hosted. They are shown once:\n\nCRITORINO_KEY=${apiKey}\nCRITORINO_WEBHOOK_SECRET=${webhookSecret}`);
} else {
  const kept = readFileSync(existsSync(FILE) ? FILE : ".env.example", "utf8");
  writeFileSync(FILE, kept.replace(/^CRITORINO_KEY=.*$/m, `CRITORINO_KEY=${apiKey}`));
  console.log(`A practice key is in ${FILE}. Put your wallet's public address there too, then run: npm run dev`);
}
