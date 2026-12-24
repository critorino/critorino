import { createBase58check } from "@scure/base";
import * as btc from "@scure/btc-signer";
import { HDNodeWallet, HDNodeVoidWallet, Mnemonic, SigningKey, computeAddress, getBytes, randomBytes, sha256 } from "ethers";

import type { ApprovedSigner } from "./signer.ts";
import type { ChainKind } from "./types.ts";

export const PATHS = {
  EVM: "m/44'/60'/0'/0",
  TRON: "m/44'/195'/0'/0",
  bitcoin: (mainnet: boolean): string => (mainnet ? "m/84'/0'/0'" : "m/84'/1'/0'"),
} as const;

export class KeyError extends Error {
  override name = "KeyError";
}

export interface DerivedAddress {
  index: number;
  address: string;
}

export interface PublicKeys {
  mainnet: boolean;
  evmXpub: string;
  tronXpub: string;
  btcXpub: string;
}

export interface SpendingKey {
  index: number | null;
  address: string;
  privateKey: string;
  signer?: ApprovedSigner;
}

const base58check = createBase58check((data: Uint8Array) => getBytes(sha256(data)));
const PRIVATE_EXTENDED = /^[xyztuv]prv/i;
const BITCOIN_VERSIONS: Record<string, { hex: string; mainnet: boolean }> = {
  xpub: { hex: "0488b21e", mainnet: true },
  ypub: { hex: "049d7cb2", mainnet: true },
  zpub: { hex: "04b24746", mainnet: true },
  tpub: { hex: "043587cf", mainnet: false },
  upub: { hex: "044a5262", mainnet: false },
  vpub: { hex: "045f1cf6", mainnet: false },
};
const TRON_PREFIX = 0x41;
const SECP256K1_ORDER = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;

function bitcoinNetwork(mainnet: boolean): typeof btc.NETWORK {
  return mainnet ? btc.NETWORK : btc.TEST_NETWORK;
}

export function normalisePhrase(phrase: string): Mnemonic {
  const cleaned = phrase.trim().toLowerCase().split(/\s+/).join(" ");
  try {
    return Mnemonic.fromPhrase(cleaned);
  } catch {
    throw new KeyError("That is not a valid recovery phrase.");
  }
}

function reversion(extendedKey: string, versionHex: string): string {
  let payload: Uint8Array;
  try {
    payload = base58check.decode(extendedKey);
  } catch {
    throw new KeyError("That is not a valid extended public key.");
  }
  if (payload.length !== 78) throw new KeyError("That is not a valid extended public key.");
  const result = new Uint8Array(payload);
  result.set(getBytes(`0x${versionHex}`), 0);
  return base58check.encode(result);
}

export function generateMnemonic(words: 12 | 24 = 12): string {
  return Mnemonic.fromEntropy(randomBytes(words === 24 ? 32 : 16)).phrase;
}

export function isValidMnemonic(phrase: string): boolean {
  try {
    normalisePhrase(phrase);
    return true;
  } catch {
    return false;
  }
}

export function publicKeysFromMnemonic(phrase: string, { mainnet = true }: { mainnet?: boolean } = {}): PublicKeys {
  const mnemonic = normalisePhrase(phrase);
  const bitcoinAccount = HDNodeWallet.fromMnemonic(mnemonic, PATHS.bitcoin(mainnet)).neuter().extendedKey;
  return {
    mainnet,
    evmXpub: HDNodeWallet.fromMnemonic(mnemonic, PATHS.EVM).neuter().extendedKey,
    tronXpub: HDNodeWallet.fromMnemonic(mnemonic, PATHS.TRON).neuter().extendedKey,
    btcXpub: reversion(bitcoinAccount, mainnet ? BITCOIN_VERSIONS["zpub"]!.hex : BITCOIN_VERSIONS["vpub"]!.hex),
  };
}

export function assertWatchOnlyKey(input: string): string {
  const key = input.trim();
  if (!key) throw new KeyError("Enter an extended public key.");
  if (PRIVATE_EXTENDED.test(key)) throw new KeyError("That is an extended private key. Only a public key can be watched.");
  if (key.split(/\s+/).length >= 8) throw new KeyError("That looks like a recovery phrase. Only a public key can be watched.");
  return key;
}

function accountNode(kind: ChainKind, extendedKey: string): { node: HDNodeVoidWallet; mainnet: boolean } {
  const key = assertWatchOnlyKey(extendedKey);
  let parsed = key;
  let mainnet = true;
  if (kind === "BITCOIN") {
    const version = BITCOIN_VERSIONS[key.slice(0, 4).toLowerCase()];
    if (!version) throw new KeyError(`Unrecognised Bitcoin key prefix "${key.slice(0, 4)}".`);
    mainnet = version.mainnet;
    parsed = reversion(key, mainnet ? BITCOIN_VERSIONS["xpub"]!.hex : BITCOIN_VERSIONS["tpub"]!.hex);
  }
  try {
    const node = HDNodeWallet.fromExtendedKey(parsed);
    if (node instanceof HDNodeWallet) throw new KeyError("That is an extended private key. Only a public key can be watched.");
    return { node, mainnet };
  } catch (error) {
    if (error instanceof KeyError) throw error;
    throw new KeyError("That is not a valid extended public key.");
  }
}

export function bitcoinKeyNetwork(extendedKey: string): boolean {
  return accountNode("BITCOIN", extendedKey).mainnet;
}

export function deriveAddresses(kind: ChainKind, extendedKey: string, start = 0, count = 20): DerivedAddress[] {
  if (kind === "SOLANA" || kind === "MONERO") throw new KeyError("These addresses do not come from an extended public key.");
  if (!Number.isInteger(start) || start < 0 || !Number.isInteger(count) || count < 0) throw new KeyError("Derivation range must be whole numbers.");
  const { node, mainnet } = accountNode(kind, extendedKey);
  const chain = kind === "BITCOIN" ? node.deriveChild(0) : node;
  const addresses: DerivedAddress[] = [];
  for (let index = start; index < start + count; index += 1) {
    const child = chain.deriveChild(index);
    const address = kind === "BITCOIN"
      ? bitcoinAddressFromPublicKey(getBytes(child.publicKey), mainnet)
      : kind === "TRON" ? tronAddressFromEvm(child.address) : child.address;
    addresses.push({ index, address });
  }
  return addresses;
}

export function spendingKeyAt(phrase: string, kind: ChainKind, index: number, { mainnet = true }: { mainnet?: boolean } = {}): SpendingKey {
  return spendingKeyBelow(spendingNode(phrase, kind, mainnet), kind, index, mainnet);
}

/** Where a family's addresses start. Above it is a hardened step, so this key leads to nothing else in the wallet. */
export function spendingNode(phrase: string, kind: ChainKind, mainnet: boolean): HDNodeWallet {
  if (kind === "SOLANA" || kind === "MONERO") throw new KeyError("This network has keys of its own.");
  return HDNodeWallet.fromMnemonic(normalisePhrase(phrase), kind === "BITCOIN" ? PATHS.bitcoin(mainnet) : kind === "TRON" ? PATHS.TRON : PATHS.EVM);
}

export function spendingKeyBelow(from: HDNodeWallet, kind: ChainKind, index: number, mainnet: boolean): SpendingKey {
  if (!Number.isInteger(index) || index < 0) throw new KeyError("The address number must be a whole number.");
  const node = (kind === "BITCOIN" ? from.deriveChild(0) : from).deriveChild(index);
  const address = kind === "BITCOIN"
    ? bitcoinAddressFromPublicKey(getBytes(node.publicKey), mainnet)
    : kind === "TRON" ? tronAddressFromEvm(node.address) : node.address;
  return { index, address, privateKey: node.privateKey };
}

export function parseHexPrivateKey(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new KeyError("Enter the private key of the address to move funds from.");
  if (trimmed.split(/\s+/).length >= 12) {
    throw new KeyError("That looks like a recovery phrase, not a private key. Use the phrase option to move funds from your derived addresses.");
  }
  const hex = /^0x/i.test(trimmed) ? trimmed.slice(2) : trimmed;
  if (!/^[0-9a-fA-F]{64}$/.test(hex)) throw new KeyError("A private key is 64 hexadecimal characters, optionally starting with 0x.");
  const scalar = BigInt(`0x${hex}`);
  if (scalar === 0n || scalar >= SECP256K1_ORDER) throw new KeyError("That private key is outside the valid range.");
  return `0x${hex.toLowerCase()}`;
}

export function importedEvmKey(value: string): SpendingKey {
  const privateKey = parseHexPrivateKey(value);
  return { index: null, address: computeAddress(privateKey), privateKey };
}

export function importedTronKey(value: string): SpendingKey {
  const privateKey = parseHexPrivateKey(value);
  return { index: null, address: tronAddressFromEvm(computeAddress(privateKey)), privateKey };
}

export function importedBitcoinKey(value: string, mainnet: boolean): SpendingKey {
  const trimmed = value.trim();
  if (!trimmed) throw new KeyError("Enter the private key (WIF) of the address to move funds from.");
  let privateKey: Uint8Array;
  try {
    privateKey = btc.WIF(bitcoinNetwork(mainnet)).decode(trimmed);
  } catch {
    let otherNetwork = false;
    try {
      btc.WIF(bitcoinNetwork(!mainnet)).decode(trimmed);
      otherNetwork = true;
    } catch {
      otherNetwork = false;
    }
    throw new KeyError(otherNetwork
      ? `That key is for ${mainnet ? "testnet" : "mainnet"}, and this console is on ${mainnet ? "mainnet" : "testnet"}.`
      : "That is not a valid WIF private key.");
  }
  const hex = `0x${Array.from(privateKey, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
  return { index: null, address: bitcoinAddressFromPublicKey(getBytes(new SigningKey(hex).compressedPublicKey), mainnet), privateKey: hex };
}

export function bitcoinAddressFromPublicKey(compressedPublicKey: Uint8Array, mainnet: boolean): string {
  const address = btc.p2wpkh(compressedPublicKey, bitcoinNetwork(mainnet)).address;
  if (!address) throw new KeyError("Could not derive a Bitcoin address.");
  return address;
}

export function isBitcoinAddress(address: string, mainnet: boolean): boolean {
  try {
    btc.Address(bitcoinNetwork(mainnet)).decode(address.trim());
    return true;
  } catch {
    return false;
  }
}

export function tronAddressFromEvm(evmAddress: string): string {
  const bytes = getBytes(evmAddress);
  const payload = new Uint8Array(21);
  payload[0] = TRON_PREFIX;
  payload.set(bytes, 1);
  return base58check.encode(payload);
}

export function tronToHex(address: string): string {
  let payload: Uint8Array;
  try {
    payload = base58check.decode(address.trim());
  } catch {
    throw new KeyError(`${address} is not a TRON address.`);
  }
  if (payload.length !== 21 || payload[0] !== TRON_PREFIX) throw new KeyError(`${address} is not a TRON address.`);
  return Array.from(payload, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function isTronAddress(address: string): boolean {
  try {
    tronToHex(address);
    return true;
  } catch {
    return false;
  }
}
