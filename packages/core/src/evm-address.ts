import { keccak_256 } from "@noble/hashes/sha3";

export function toChecksumAddress(address: string): string {
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error(`${address} is not a 20-byte hex address.`);
  const hex = address.slice(2).toLowerCase();
  const hash = keccak_256(new TextEncoder().encode(hex));
  return `0x${[...hex].map((char, index) => {
    const nibble = ((hash[index >> 1] ?? 0) >> (index % 2 === 0 ? 4 : 0)) & 0x0f;
    return /[a-f]/.test(char) && nibble >= 8 ? char.toUpperCase() : char;
  }).join("")}`;
}

export function checksumProblem(address: string): string | null {
  const hex = address.slice(2);
  if (!address.startsWith("0x") || !/^[0-9a-fA-F]{40}$/.test(hex)) return `${address} is not a 20-byte hex address`;
  if (hex === hex.toLowerCase() || hex === hex.toUpperCase()) return `${address} has no EIP-55 checksum; use the mixed-case form`;
  return toChecksumAddress(address) === address ? null : `${address} has a bad EIP-55 checksum`;
}
