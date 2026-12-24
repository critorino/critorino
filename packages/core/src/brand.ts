import { hmac } from "@noble/hashes/hmac";
import { sha256 } from "@noble/hashes/sha2";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils";

import type { PaymentPayload } from "./paylink.ts";

export interface Brand {
  name: string;
  color: string | null;
  logo: string | null;
}

const MARK = /^(brd_[0-9a-f]{16})\.([0-9a-f]{32})$/;

/** Who is paid, for what and how much. A brand is signed for exactly this, so on any other link it means nothing. */
export function brandDigest(payload: Pick<PaymentPayload, "o" | "c" | "a" | "q" | "k" | "r">): string {
  const addresses = Object.entries(payload.r).sort(([a], [b]) => (a < b ? -1 : 1));
  return bytesToHex(sha256(utf8ToBytes(JSON.stringify([payload.o, payload.c, payload.a, payload.q ?? null, payload.k ?? null, addresses]))));
}

const proof = (secret: string, id: string, digest: string): string => bytesToHex(hmac(sha256, utf8ToBytes(`brand:${secret}`), utf8ToBytes(`${id}:${digest}`))).slice(0, 32);

export const signBrand = (secret: string, id: string, digest: string): string => `${id}.${proof(secret, id, digest)}`;

export function readMark(mark: unknown): { id: string; proof: string } | null {
  const [, id, given] = (typeof mark === "string" && MARK.exec(mark)) || [];
  return id && given ? { id, proof: given } : null;
}

/** The id of a brand whose mark was made for this link, or null. */
export function checkMark(secret: string, mark: unknown, digest: string): string | null {
  const read = readMark(mark);
  if (!read) return null;
  const right = proof(secret, read.id, digest);
  let difference = 0;
  for (let index = 0; index < right.length; index += 1) difference |= right.charCodeAt(index) ^ read.proof.charCodeAt(index);
  return difference === 0 ? read.id : null;
}

function luminance(color: string): number {
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((at) => {
    const value = Number.parseInt(color.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export const isColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/.test(value);

/** White while it reads well (4.5 to 1), black on anything lighter, which then reads even better. */
export const inkOn = (color: string): "#000000" | "#ffffff" => (1.05 / (luminance(color) + 0.05) >= 4.5 ? "#ffffff" : "#000000");
