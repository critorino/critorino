import { AbiCoder, computeAddress, Contract, getAddress, hexlify, isAddress, keccak256, type Provider, randomBytes, SigningKey, toUtf8Bytes, Wallet } from "ethers";

import { MULTICALL3_ADDRESS, supportsGasless } from "./evm.ts";
import type { SpendingKey } from "./keys.ts";

/* Payments signed today and sent on a later day by somebody else. USDC has this built in (EIP-3009): the owner signs who gets
   how much and from what moment on, and the contract refuses it before then, for anyone else, or a second time. Whoever sends
   it pays the network fee and can change nothing. */

const FIELDS = "address from,address to,uint256 value,uint256 validAfter,uint256 validBefore,bytes32 nonce";
const TYPE_HASH = keccak256(toUtf8Bytes(`TransferWithAuthorization(${FIELDS})`));
const TYPES = { TransferWithAuthorization: FIELDS.split(",").map((field) => { const [type = "", name = ""] = field.split(" "); return { type, name }; }) };
const TOKEN = ["function name() view returns (string)", "function version() view returns (string)"];

/* Calls are written by hand. A list of a hundred people takes a library many times the processor time that a small server
   or a free plan allows, and every value here fills exactly one 32-byte word. */
const word = (value: string | number | bigint): string => (typeof value === "string" ? value.slice(2).toLowerCase() : value.toString(16)).padStart(64, "0");
const TRANSFER = "e3ee160e";
const USED = "e94a0102";
const BALANCE = "70a08231";
const SEPARATOR = "3644e515";
const TOGETHER = "82ad56cb";
/** The part of every such network that says whose signature it is. */
const RECOVER = "0x0000000000000000000000000000000000000001";
/** A signature has a twin with a larger second half, and the token refuses that one. */
const HALF = "7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0";

/** On Ethereum itself one transfer can cost dollars, so nobody could send it for the payer. */
const TOO_DEAR = new Set([1, 11155111]);
export const canSchedule = (chainId: number | null, token: string | null | undefined): boolean => chainId !== null && !TOO_DEAR.has(chainId) && supportsGasless(chainId, token);

export interface ScheduledPayment {
  to: string;
  /** In the token's smallest unit. */
  value: string;
  /** Seconds. The token refuses the payment before the first and after the second. */
  after: number;
  before: number;
  nonce: string;
  signature: string;
}

export class ScheduleError extends Error {
  override name = "ScheduleError";
}

/** Signs each payment on this device. Needs the key itself, so a phone that keeps it in its own core cannot do this yet. */
export async function signPayments(options: { key: SpendingKey; provider: Provider; token: string; chainId: number; payments: readonly { to: string; value: bigint; after: number; before: number }[] }): Promise<ScheduledPayment[]> {
  const { key, provider, token, chainId } = options;
  if (!canSchedule(chainId, token)) throw new ScheduleError("Payments for later work with USDC on Base, Arbitrum and Polygon.");
  if (!key.privateKey) throw new ScheduleError("Payments for later cannot be signed with a key kept by the phone. Use the 12 words.");
  const contract = new Contract(token, TOKEN, provider);
  const domain = { name: (await contract.getFunction("name")()) as string, version: (await contract.getFunction("version")()) as string, chainId, verifyingContract: token };
  const wallet = new Wallet(key.privateKey);
  const signed: ScheduledPayment[] = [];
  for (const { to, value, after, before } of options.payments) {
    if (!isAddress(to) || value <= 0n || before <= after) throw new ScheduleError("A payment is not complete.");
    const nonce = hexlify(randomBytes(32));
    const signature = await wallet.signTypedData(domain, TYPES, { from: key.address, to: getAddress(to), value, validAfter: after, validBefore: before, nonce });
    signed.push({ to: getAddress(to), value: value.toString(), after, before, nonce, signature });
  }
  return signed;
}

export interface Call {
  to: string;
  data: string;
}

interface Answer {
  success: boolean;
  data: string;
}

/** Many calls to one contract as a single one, where a call that fails does not stop the rest. */
function together(target: string, calls: readonly string[]): Call {
  let offset = calls.length * 32;
  const heads: string[] = [];
  const bodies: string[] = [];
  for (const data of calls) {
    const room = Math.ceil(data.length / 64) * 64;
    heads.push(word(offset));
    bodies.push(word(target), word(1), word(96), word(data.length / 2), data.padEnd(room, "0"));
    offset += 128 + room / 2;
  }
  return { to: MULTICALL3_ADDRESS, data: `0x${TOGETHER}${word(32)}${word(calls.length)}${heads.join("")}${bodies.join("")}` };
}

function answers(answer: string, count: number): Answer[] {
  const hex = answer.slice(2);
  const read = (byte: number): number => {
    const value = Number.parseInt(hex.slice(byte * 2, byte * 2 + 64), 16);
    if (!Number.isSafeInteger(value) || value > hex.length) throw new ScheduleError("The network's answer makes no sense.");
    return value;
  };
  const list = read(0);
  if (read(list) !== count) throw new ScheduleError("The network's answer makes no sense.");
  return Array.from({ length: count }, (_, position) => {
    const item = list + 32 + read(list + 32 + position * 32);
    const bytes = item + read(item + 32);
    return { success: read(item) === 1, data: hex.slice((bytes + 32) * 2, (bytes + 32 + read(bytes)) * 2) };
  });
}

const parts = (signature: string): { r: string; s: string; v: number } => {
  if (!/^0x[0-9a-f]{130}$/i.test(signature)) throw new ScheduleError("A signature is not complete.");
  const last = Number.parseInt(signature.slice(130), 16);
  return { r: signature.slice(2, 66).toLowerCase(), s: signature.slice(66, 130).toLowerCase(), v: last < 27 ? last + 27 : last };
};

/** Asks the network whose signature each payment carries. Compare them with the payer before trusting anything else in them. */
export function askSigners(separator: string, from: string, payments: readonly ScheduledPayment[]): Call {
  return together(RECOVER, payments.map(({ to, value, after, before, nonce, signature }) => {
    const body = keccak256(`0x${TYPE_HASH.slice(2)}${word(from)}${word(to)}${word(BigInt(value))}${word(after)}${word(before)}${word(nonce)}`);
    const { r, s, v } = parts(signature);
    return `${keccak256(`0x1901${separator.slice(2)}${body.slice(2)}`).slice(2)}${word(s > HALF ? 0 : v)}${r}${s}`;
  }));
}
/** In lower case. Null for a signature that is nobody's. */
export const readSigners = (answer: string, count: number): (string | null)[] => answers(answer, count).map(({ success, data }) => (success && data.length === 64 ? `0x${data.slice(24)}` : null));

export const separatorCall = `0x${SEPARATOR}`;

/** One transaction for many payments. One that fails does not stop the others, so a gas estimate would come out too low: give it a limit. */
export const payTogether = (token: string, from: string, payments: readonly ScheduledPayment[]): Call => together(token, payments.map(({ to, value, after, before, nonce, signature }) => {
  const { r, s, v } = parts(signature);
  return `${TRANSFER}${word(from)}${word(to)}${word(BigInt(value))}${word(after)}${word(before)}${word(nonce)}${word(v)}${r}${s}`;
}));
/** For each payment, null when it would go through, or the token's own words for why not. */
export const whyNot = (answer: string, count: number): (string | null)[] => answers(answer, count).map(({ success, data }) => {
  if (success) return null;
  try {
    return AbiCoder.defaultAbiCoder().decode(["string"], `0x${data.slice(8)}`)[0] as string;
  } catch {
    return "refused";
  }
});

const withPrefix = (key: string): string => (key.startsWith("0x") ? key : `0x${key}`);
export const addressOf = (key: string): string => computeAddress(withPrefix(key));

function bytesOf(hex: string): Uint8Array {
  const digit = (at: number): number => { const code = hex.charCodeAt(at); return code < 58 ? code - 48 : code - 87; };
  const bytes = new Uint8Array(hex.length / 2);
  for (let at = 0; at < bytes.length; at += 1) bytes[at] = digit(at * 2) * 16 + digit(at * 2 + 1);
  return bytes;
}

const even = (hex: string): string => (hex.length % 2 ? `0${hex}` : hex);
const number = (value: bigint | number): string => (value ? even(value.toString(16)) : "");
const sized = (hex: string, start: number): string => {
  const length = hex.length / 2;
  const written = even(length.toString(16));
  return length < 56 ? `${(start + length).toString(16)}${hex}` : `${(start + 55 + written.length / 2).toString(16)}${written}${hex}`;
};
const item = (hex: string): string => (hex.length === 2 && hex < "80" ? hex : sized(hex, 0x80));
const EMPTY_LIST = "c0";

/** Signs the transaction that carries the payments, with the wallet of whoever sends them and pays the network fee. */
export function signBatch(key: string, { to, data }: Call, { chainId, nonce, gasLimit, maxFeePerGas, maxPriorityFeePerGas }: { chainId: number; nonce: number; gasLimit: bigint; maxFeePerGas: bigint; maxPriorityFeePerGas: bigint }): { raw: string; hash: string } {
  const fields = `${[chainId, nonce, maxPriorityFeePerGas, maxFeePerGas, gasLimit].map((value) => item(number(value))).join("")}${item(to.slice(2).toLowerCase())}${item("")}${item(data.slice(2).toLowerCase())}${EMPTY_LIST}`;
  const { r, s, yParity } = new SigningKey(withPrefix(key)).sign(keccak256(bytesOf(`02${sized(fields, 0xc0)}`)));
  const raw = `02${sized(`${fields}${item(number(yParity))}${item(number(BigInt(r)))}${item(number(BigInt(s)))}`, 0xc0)}`;
  return { raw: `0x${raw}`, hash: keccak256(bytesOf(raw)) };
}

/** Which payments the token has already made, and what the payer holds. */
export const askUsed = (token: string, from: string, nonces: readonly string[]): Call => together(token, [`${BALANCE}${word(from)}`, ...nonces.map((nonce) => `${USED}${word(from)}${word(nonce)}`)]);
export function readUsed(answer: string, count: number): { balance: bigint; used: boolean[] } {
  const all = answers(answer, count + 1);
  if (all.some(({ success, data }) => !success || data.length !== 64)) throw new ScheduleError("The token did not answer.");
  const [balance = 0n, ...used] = all.map(({ data }) => BigInt(`0x${data}`));
  return { balance, used: used.map((value) => value === 1n) };
}

export const isNonce = (value: unknown): value is string => typeof value === "string" && /^0x[0-9a-f]{64}$/i.test(value);
