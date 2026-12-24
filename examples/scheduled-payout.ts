// Pays several people on a later day. You sign here, and the service only sends: it never sees your key.
//
//   npm install ethers
//   CRITORINO_KEY=crt_live_... PAYER_KEY=0x... node examples/scheduled-payout.ts 2027-01-31T14:00:00Z
//
// PAYER_KEY is the private key of the address that pays. Use one that holds little else, and never put it in a web page.
import { hexlify, JsonRpcProvider, Contract, parseUnits, randomBytes, Wallet } from "ethers";

const PEOPLE = [
  { to: "0x505e71695E9bc45943c58adEC1650577BcA68fD9", amount: "1200.50", name: "Ana" },
  { to: "0x927FcC1d1860E22448E7031cd74D47695178eADA", amount: "800", name: "Luis" },
];
const BASE = { id: "BASE", chainId: 8453, rpc: "https://mainnet.base.org", usdc: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" };

const { CRITORINO_KEY: key, PAYER_KEY: secret } = process.env;
const day = Date.parse(process.argv[2] ?? "");
if (!key || !secret || Number.isNaN(day)) throw new Error("Set CRITORINO_KEY and PAYER_KEY, and give the moment to pay.");

const wallet = new Wallet(secret);
const token = new Contract(BASE.usdc, ["function name() view returns (string)", "function version() view returns (string)"], new JsonRpcProvider(BASE.rpc, BASE.chainId, { staticNetwork: true }));
const domain = { name: await token.getFunction("name")(), version: await token.getFunction("version")(), chainId: BASE.chainId, verifyingContract: BASE.usdc };
const types = { TransferWithAuthorization: [
  { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
  { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" },
] };

// A week to try, in case the address is short of USDC on the day.
const validAfter = Math.floor(day / 1000);
const validBefore = validAfter + 7 * 86_400;
const payments = await Promise.all(PEOPLE.map(async ({ to, amount, name }) => {
  const nonce = hexlify(randomBytes(32));
  const signature = await wallet.signTypedData(domain, types, { from: wallet.address, to, value: parseUnits(amount, 6), validAfter, validBefore, nonce });
  return { to, amount, name, nonce, signature };
}));

const response = await fetch(`${process.env["CRITORINO_API"] ?? "https://api.critorino.com"}/api/v1/payouts`, {
  method: "POST",
  headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "idempotency-key": `payout-${wallet.address}-${validAfter}` },
  body: JSON.stringify({ name: "Team", network: BASE.id, from: wallet.address, at: new Date(validAfter * 1000).toISOString(), until: new Date(validBefore * 1000).toISOString(), payments }),
});
const answer = await response.json();
if (!response.ok) throw new Error(`${answer.error.message} ${answer.error.hint}`);
console.log(`${answer.id}: ${answer.total} USDC to ${answer.people} people on ${answer.at}. Keep at least that much in ${answer.from}.`);
