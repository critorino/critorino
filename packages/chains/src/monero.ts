import { ed25519 } from "@noble/curves/ed25519.js";
import { keccak_256 } from "@noble/hashes/sha3.js";
import { bytesToHex as toHex, hexToBytes as fromHex } from "@noble/hashes/utils.js";
import { HDNodeWallet, getBytes } from "ethers";

import { base58Decode, base58Encode } from "@critorino/core/base58";

import { KeyError, normalisePhrase } from "./keys.ts";

/* Monero for whoever gets paid: keys, one address for each request, and reading payments with the view key. A view key shows
   what arrived and cannot spend. Nothing here signs a Monero transaction. */

type Point = InstanceType<typeof ed25519.Point>;
const { Point } = ed25519;
const ORDER = Point.Fn.ORDER;
/** The second generator, which hides amounts in a transaction. */
const H = Point.fromHex("8b655970153799af2aeadc9ff1add0ea6c7251d54154cfa92c173a0dd39c1f94");

export class MoneroError extends Error {
  override name = "MoneroError";
}

const text = new TextEncoder();
const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};
const hash = (...parts: Uint8Array[]): Uint8Array => keccak_256(join(...parts));
const readScalar = (bytes: Uint8Array): bigint => bytes.reduceRight((sum, byte) => (sum << 8n) | BigInt(byte), 0n);
const writeScalar = (value: bigint): Uint8Array => Uint8Array.from({ length: 32 }, (_, index) => Number((value >> BigInt(8 * index)) & 255n));
const hashToScalar = (...parts: Uint8Array[]): bigint => readScalar(hash(...parts)) % ORDER;
const little32 = (value: number): Uint8Array => Uint8Array.from([value & 255, (value >>> 8) & 255, (value >>> 16) & 255, value >>> 24]);
/** Everything multiplied here is public or the person's own view key on their own device, so speed is what matters. */
const times = (point: Point, scalar: bigint): Point => (scalar === 0n ? Point.ZERO : point.multiplyUnsafe(scalar));
const G = (scalar: bigint): Point => (scalar === 0n ? Point.ZERO : Point.BASE.multiply(scalar));

function varint(value: number): Uint8Array {
  const out: number[] = [];
  let rest = value;
  while (rest >= 128) {
    out.push((rest % 128) | 128);
    rest = Math.floor(rest / 128);
  }
  return Uint8Array.from([...out, rest]);
}

const POINT = /^[0-9a-f]{64}$/i;
function point(bytes: Uint8Array): Point | null {
  try {
    return Point.fromBytes(bytes);
  } catch {
    return null;
  }
}

/* Addresses */

export interface MoneroAddress {
  network: "mainnet" | "stagenet" | "testnet";
  kind: "main" | "integrated" | "subaddress";
  /** Public spend key and public view key, in hex. */
  spend: string;
  view: string;
}

const PREFIXES: Readonly<Record<number, [MoneroAddress["network"], MoneroAddress["kind"]]>> = {
  18: ["mainnet", "main"], 19: ["mainnet", "integrated"], 42: ["mainnet", "subaddress"],
  24: ["stagenet", "main"], 25: ["stagenet", "integrated"], 36: ["stagenet", "subaddress"],
  53: ["testnet", "main"], 54: ["testnet", "integrated"], 63: ["testnet", "subaddress"],
};
const BLOCK_SIZES = [0, 2, 3, 5, 6, 7, 9, 10, 11] as const;

function encodeBlocks(bytes: Uint8Array): string {
  let out = "";
  for (let at = 0; at < bytes.length; at += 8) {
    const block = bytes.subarray(at, at + 8);
    const digits = base58Encode(block).replace(/^1+(?=.)/, "");
    out += (block.every((byte) => byte === 0) ? "" : digits).padStart(BLOCK_SIZES[block.length]!, "1");
  }
  return out;
}

function decodeBlocks(address: string): Uint8Array | null {
  const parts: Uint8Array[] = [];
  for (let at = 0; at < address.length; at += 11) {
    const block = address.slice(at, at + 11);
    const size = BLOCK_SIZES.indexOf(block.length as (typeof BLOCK_SIZES)[number]);
    const decoded = base58Decode(block.replace(/^1+/, "") || "1");
    if (size <= 0 || !decoded) return null;
    const value = block.replace(/^1+/, "") ? decoded : new Uint8Array(0);
    if (value.length > size) return null;
    parts.push(join(new Uint8Array(size - value.length), value));
  }
  return join(...parts);
}

export function readMoneroAddress(address: string): MoneroAddress | null {
  const value = address.trim();
  if (value.length !== 95 && value.length !== 106) return null;
  const bytes = decodeBlocks(value);
  if (!bytes || bytes.length < 69) return null;
  const body = bytes.subarray(0, -4);
  if (toHex(hash(body).subarray(0, 4)) !== toHex(bytes.subarray(-4))) return null;
  const [network, kind] = PREFIXES[body[0]!] ?? [];
  if (!network || !kind || body.length !== (kind === "integrated" ? 73 : 65)) return null;
  const [spend, view] = [body.subarray(1, 33), body.subarray(33, 65)];
  return point(spend) && point(view) ? { network, kind, spend: toHex(spend), view: toHex(view) } : null;
}

export const isMoneroAddress = (address: string, mainnet: boolean): boolean => {
  const read = readMoneroAddress(address);
  return read !== null && (read.network === "mainnet") === mainnet;
};

function writeAddress(prefix: number, spend: Uint8Array, view: Uint8Array): string {
  const body = join(Uint8Array.of(prefix), spend, view);
  return encodeBlocks(join(body, hash(body).subarray(0, 4)));
}

/* Keys */

/** What a device keeps to watch a Monero wallet: the private view key and the public spend key, in hex. */
export interface MoneroWatch {
  view: string;
  spend: string;
}

/** The same keys a hardware wallet makes from these words: BIP-32 at m/44'/128'/0'/0/0, hashed into a Monero spend key. */
function spendKeyFromPhrase(phrase: string): bigint {
  const node = HDNodeWallet.fromMnemonic(normalisePhrase(phrase), "m/44'/128'/0'/0/0");
  return hashToScalar(getBytes(node.privateKey));
}

const viewKeyOf = (spend: bigint): bigint => hashToScalar(writeScalar(spend));

export function moneroFromPhrase(phrase: string): MoneroWatch {
  const spend = spendKeyFromPhrase(phrase);
  return { view: toHex(writeScalar(viewKeyOf(spend))), spend: toHex(G(spend).toBytes()) };
}

/** Checks that a view key belongs to an address before trusting either. */
export function moneroFromViewKey(address: string, viewKey: string, mainnet: boolean): MoneroWatch {
  const read = readMoneroAddress(address);
  if (!read || (read.network === "mainnet") !== mainnet) throw new KeyError("That is not a Monero address of this network.");
  if (read.kind !== "main") throw new KeyError(`Use the wallet's main address, which starts with ${mainnet ? "4" : "5"}, not one of its other addresses.`);
  const key = viewKey.trim().toLowerCase();
  if (!POINT.test(key) || readScalar(fromHex(key)) >= ORDER) throw new KeyError("The private view key is 64 letters and digits, from 0 to 9 and a to f.");
  if (toHex(G(readScalar(fromHex(key))).toBytes()) === read.view) return { view: key, spend: read.spend };
  if (toHex(G(readScalar(fromHex(key))).toBytes()) === read.spend) throw new KeyError("That is the private spend key, which can move your money. Paste the view key instead, and keep that one to yourself.");
  throw new KeyError("That view key does not belong to that address.");
}

/** The 25 words that open this wallet in any Monero wallet. */
export async function moneroSeed(phrase: string): Promise<string[]> {
  const { MONERO_WORDS: words } = await import("./monero-words.ts");
  const key = writeScalar(spendKeyFromPhrase(phrase));
  const count = words.length;
  const out: string[] = [];
  for (let at = 0; at < 32; at += 4) {
    const value = Number(readScalar(key.subarray(at, at + 4)));
    const first = value % count;
    const second = (Math.floor(value / count) + first) % count;
    out.push(words[first]!, words[second]!, words[(Math.floor(value / count / count) + second) % count]!);
  }
  return [...out, out[crc32(text.encode(out.map((word) => word.slice(0, 3)).join(""))) % out.length]!];
}

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

const SUBADDRESS = Uint8Array.from([...text.encode("SubAddr"), 0]);

function subaddressSpend(watch: MoneroWatch, index: number): Point {
  const spend = Point.fromHex(watch.spend);
  if (index === 0) return spend;
  return spend.add(G(hashToScalar(SUBADDRESS, fromHex(watch.view), little32(0), little32(index))));
}

/** Address 0 is the wallet's main address. The rest are subaddresses, which nobody can tie to each other. */
export function moneroAddressAt(watch: MoneroWatch, index: number, mainnet: boolean): string {
  const spend = subaddressSpend(watch, index);
  const view = readScalar(fromHex(watch.view));
  if (index === 0) return writeAddress(mainnet ? 18 : 24, spend.toBytes(), G(view).toBytes());
  return writeAddress(mainnet ? 42 : 36, spend.toBytes(), times(spend, view).toBytes());
}

/* Transactions */

interface Output {
  key: Uint8Array;
  viewTag: number | null;
  amount: Uint8Array;
  commitment: Uint8Array;
}

export interface MoneroTransaction {
  id: string;
  /** A block number or a time until which the money cannot move. 0 when it can move at once. */
  unlock: bigint;
  outputs: Output[];
  keys: Uint8Array[];
  additional: Uint8Array[];
}

class Reader {
  #bytes: Uint8Array;
  at = 0;
  constructor(bytes: Uint8Array) {
    this.#bytes = bytes;
  }
  get left(): number {
    return this.#bytes.length - this.at;
  }
  take(length: number): Uint8Array {
    if (length < 0 || length > this.left) throw new MoneroError("A Monero transaction ended too soon.");
    this.at += length;
    return this.#bytes.subarray(this.at - length, this.at);
  }
  byte(): number {
    return this.take(1)[0]!;
  }
  number(): bigint {
    let value = 0n;
    for (let shift = 0n; shift < 70n; shift += 7n) {
      const byte = this.byte();
      value |= BigInt(byte & 127) << shift;
      if (byte < 128) return value;
    }
    throw new MoneroError("A Monero transaction has a number that is too long.");
  }
  count(most = 10_000): number {
    const value = this.number();
    if (value > BigInt(most)) throw new MoneroError("A Monero transaction lists too many parts.");
    return Number(value);
  }
}

/** A form this code does not know. Monero changes its format every few years, and guessing would hide payments. */
const unknownForm = (what: string): never => {
  throw new MoneroError(`Monero has started using a new kind of ${what}. Update Critorino to read it.`);
};

/** Reads the part of a transaction that says who is paid. The id is worked out from it, so a node cannot change a byte. */
export function readMoneroTransaction(pruned: string, prunableHash: string): MoneroTransaction | null {
  const bytes = fromHex(pruned);
  const reader = new Reader(bytes);
  const version = reader.number();
  // Version 1 is from before 2017.
  if (version === 1n) return null;
  if (version !== 2n) unknownForm("transaction");
  const unlock = reader.number();
  for (let left = reader.count(); left > 0; left -= 1) {
    const kind = reader.byte();
    // What miners are paid. It is not a payment to a shop.
    if (kind === 0xff) return null;
    if (kind !== 2) unknownForm("input");
    reader.number();
    for (let ring = reader.count(); ring > 0; ring -= 1) reader.number();
    reader.take(32);
  }
  const targets: Pick<Output, "key" | "viewTag">[] = [];
  for (let left = reader.count(); left > 0; left -= 1) {
    reader.number();
    const kind = reader.byte();
    if (kind !== 2 && kind !== 3) unknownForm("output");
    const key = reader.take(32);
    targets.push({ key, viewTag: kind === 3 ? reader.byte() : null });
  }
  const { keys, additional } = readExtra(reader.take(reader.count(1 << 20)));
  const prefixEnd = reader.at;
  const form = reader.byte();
  if (form !== 5 && form !== 6) unknownForm("signature");
  reader.number();
  const amounts = targets.map(() => reader.take(8));
  const commitments = targets.map(() => reader.take(32));
  if (reader.left !== 0) throw new MoneroError("A Monero transaction has something left over.");
  const id = toHex(hash(hash(bytes.subarray(0, prefixEnd)), hash(bytes.subarray(prefixEnd)), fromHex(prunableHash)));
  return { id, unlock, keys, additional, outputs: targets.map((target, index) => ({ ...target, amount: amounts[index]!, commitment: commitments[index]! })) };
}

/** The keys a sender leaves so that the receiver can find the payment. Anything else in this field is skipped. */
function readExtra(extra: Uint8Array): { keys: Uint8Array[]; additional: Uint8Array[] } {
  const reader = new Reader(extra);
  const keys: Uint8Array[] = [];
  let additional: Uint8Array[] = [];
  try {
    while (reader.left > 0) {
      const tag = reader.byte();
      if (tag === 1) keys.push(reader.take(32));
      else if (tag === 4) additional = Array.from({ length: reader.count() }, () => reader.take(32));
      else if (tag === 2 || tag === 3 || tag === 0xde) reader.take(reader.count(1 << 20));
      else break;
    }
  } catch {
    // The sender wrote it badly. What was read before still counts.
  }
  return { keys, additional };
}

export interface MoneroPayment {
  index: number;
  amount: bigint;
  id: string;
  /** Tells a payment made twice to the same one-time key, of which only one can ever be spent. */
  key: string;
  unlock: bigint;
}

const AMOUNT = text.encode("amount");
const MASK = text.encode("commitment_mask");
const TAG = text.encode("view_tag");

/** Opens an output with the secret that sender and receiver share. Null when it is for somebody else. */
function open(output: Output, position: number, shared: Uint8Array): { owner: () => string; secret: () => Uint8Array } | null {
  if (output.viewTag !== null && hash(TAG, shared, varint(position))[0] !== output.viewTag) return null;
  const scalar = hashToScalar(shared, varint(position));
  const key = point(output.key);
  if (!key) return null;
  return { owner: () => toHex(key.subtract(G(scalar)).toBytes()), secret: () => writeScalar(scalar) };
}

/** The amount, only if it is the one the network checked. A sender can write any number, but cannot make this add up. */
function amountOf(output: Output, secret: Uint8Array): bigint | null {
  const pad = hash(AMOUNT, secret);
  const amount = readScalar(output.amount.map((byte, index) => byte ^ pad[index]!));
  const expected = G(hashToScalar(MASK, secret)).add(times(H, amount));
  return toHex(expected.toBytes()) === toHex(output.commitment) ? amount : null;
}

export interface MoneroReader {
  read(transaction: MoneroTransaction): MoneroPayment[];
}

/** Finds payments to these addresses of a wallet. */
export function moneroReader(watch: MoneroWatch, indexes: Iterable<number>): MoneroReader {
  const view = readScalar(fromHex(watch.view));
  const owners = new Map(Array.from(new Set(indexes), (index) => [toHex(subaddressSpend(watch, index).toBytes()), index]));
  const share = (bytes: Uint8Array | undefined): Uint8Array | null => {
    const key = bytes && point(bytes);
    return key ? times(key, view).clearCofactor().toBytes() : null;
  };
  return {
    read(transaction) {
      const found: MoneroPayment[] = [];
      const shared = transaction.keys.map(share);
      const additional = transaction.additional.length === transaction.outputs.length ? transaction.additional : [];
      transaction.outputs.forEach((output, position) => {
        for (const secret of [...shared, additional.length ? share(additional[position]) : null]) {
          const opened = secret && open(output, position, secret);
          const index = opened ? owners.get(opened.owner()) : undefined;
          if (!opened || index === undefined) continue;
          const amount = amountOf(output, opened.secret());
          if (amount !== null) found.push({ index, amount, id: transaction.id, key: toHex(output.key), unlock: transaction.unlock });
          return;
        }
      });
      return found;
    },
  };
}

/** What a transaction paid to an address, proved with the key that only its sender has. The key cannot move money. */
export function provenMoneroAmount(transaction: MoneroTransaction, senderKey: string, address: string): bigint {
  const to = readMoneroAddress(address);
  if (!to) throw new MoneroError("The seller's Monero address could not be read.");
  const text = senderKey.trim().toLowerCase().replace(/^0x/, "");
  if (!/^(?:[0-9a-f]{64})+$/.test(text)) throw new MoneroError("The transaction key is 64 letters and digits, from 0 to 9 and a to f.");
  const keys = text.match(/.{64}/g)!.map((part) => readScalar(fromHex(part)));
  if (keys.some((key) => key >= ORDER || key === 0n)) throw new MoneroError("That is not a transaction key.");
  const view = Point.fromHex(to.view);
  const share = (key: bigint): Uint8Array => times(view, key).clearCofactor().toBytes();
  const [main, ...additional] = keys.map(share);
  const seen = new Set<string>();
  return transaction.outputs.reduce((sum, output, position) => {
    for (const secret of [main, additional[position]]) {
      const opened = secret && open(output, position, secret);
      if (!opened || opened.owner() !== to.spend || seen.has(toHex(output.key))) continue;
      seen.add(toHex(output.key));
      return sum + (amountOf(output, opened.secret()) ?? 0n);
    }
    return sum;
  }, 0n);
}
