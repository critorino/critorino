import { getAddress } from "ethers";

import type { AddressMap, ChainEnv, NetworkId } from "@critorino/core/paylink";

import { isBitcoinAddress, isTronAddress } from "./keys.ts";
import { isMoneroAddress } from "./monero.ts";
import { isSolanaAddress } from "./solana.ts";

export interface AddressProblem {
  network: NetworkId;
  message: string;
}

const NAMES: Record<NetworkId, string> = {
  BITCOIN: "Bitcoin", ETHEREUM: "Ethereum", BASE: "Base", ARBITRUM: "Arbitrum", POLYGON: "Polygon", TRON: "TRON", BNB: "BNB Smart Chain", SOLANA: "Solana", MONERO: "Monero",
};

export function normalizeAddress(network: NetworkId, address: string, env: ChainEnv): string {
  const text = address.trim();
  const name = NAMES[network];
  if (network === "BITCOIN") {
    if (isBitcoinAddress(text, env === "mainnet")) return text;
    if (isBitcoinAddress(text, env !== "mainnet")) {
      throw new Error(`That Bitcoin address is for ${env === "mainnet" ? "testnet" : "mainnet"}, not ${env}.`);
    }
    throw new Error(`That is not a valid ${name} address. Check for a missing or mistyped character.`);
  }
  if (network === "TRON") {
    if (isTronAddress(text)) return text;
    throw new Error(`That is not a valid ${name} address. TRON addresses start with T and have a checksum.`);
  }
  if (network === "SOLANA") {
    if (isSolanaAddress(text)) return text;
    throw new Error(/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)
      ? `That ${name} address is not a wallet address. Copy the receiving address from your wallet.`
      : `That is not a valid ${name} address. Check for a missing or mistyped character.`);
  }
  if (network === "MONERO") {
    if (isMoneroAddress(text, true)) return text;
    throw new Error(`That is not a valid ${name} address. It starts with 4 or 8, has 95 characters and a checksum.`);
  }
  if (!/^0x[0-9a-fA-F]{40}$/.test(text)) throw new Error(`That is not a valid ${name} address. It must be 0x followed by 40 hex characters.`);
  try {
    return getAddress(text);
  } catch {
    throw new Error(`That ${name} address fails its checksum, so one character is probably wrong. Copy it again from your wallet.`);
  }
}

export function checkAddresses(addresses: AddressMap, env: ChainEnv): { addresses: AddressMap; problems: AddressProblem[] } {
  const clean: AddressMap = {};
  const problems: AddressProblem[] = [];
  for (const [network, address] of Object.entries(addresses) as [NetworkId, string][]) {
    try {
      clean[network] = normalizeAddress(network, address, env);
    } catch (error) {
      problems.push({ network, message: (error as Error).message });
    }
  }
  return { addresses: clean, problems };
}

export interface DetectedAddress {
  address: string;
  networks: NetworkId[];
}

const EVM_NETWORKS: readonly NetworkId[] = ["ETHEREUM", "BASE", "ARBITRUM", "POLYGON", "BNB"];

export function detectAddress(value: string, env: ChainEnv, offered: readonly NetworkId[]): DetectedAddress {
  const text = value.trim();
  const among = (candidates: readonly NetworkId[]): NetworkId[] => candidates.filter((network) => offered.includes(network));
  let networks: NetworkId[];
  if (/^0x/i.test(text)) networks = among(EVM_NETWORKS);
  else if (/^(bc1|tb1)/i.test(text)) networks = among(["BITCOIN"]);
  else if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(text)) networks = among(["TRON"]);
  else if (/^[123mn][1-9A-HJ-NP-Za-km-z]{24,34}$/.test(text) && text.length <= 35) networks = among(["BITCOIN"]);
  else if (/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(text)) networks = among(["SOLANA"]);
  else if (/^[48][1-9A-HJ-NP-Za-km-z]{94}(?:[1-9A-HJ-NP-Za-km-z]{11})?$/.test(text)) networks = among(["MONERO"]);
  else throw new Error("That is not a Bitcoin, EVM, TRON, Solana or Monero address. Copy the receiving address from your wallet.");
  const first = networks[0];
  if (!first) throw new Error("That address is for a network not offered here.");
  return { address: normalizeAddress(first, text, env), networks };
}
