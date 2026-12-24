const NETWORK_NAMES: Readonly<Record<string, string>> = {
  btc: "Bitcoin", eth: "Ethereum", base: "Base", arbitrum: "Arbitrum", matic: "Polygon", bsc: "BNB Smart Chain",
  trx: "TRON", sol: "Solana", ton: "TON", avaxc: "Avalanche", xmr: "Monero", ltc: "Litecoin", doge: "Dogecoin",
  xrp: "XRP Ledger", ada: "Cardano", op: "Optimism", zksync: "zkSync", lightning: "Lightning", dot: "Polkadot",
};

export const knownNetwork = (network: string): string | null => NETWORK_NAMES[network] ?? null;

export function networkName(network: string): string {
  return NETWORK_NAMES[network] ?? network.toUpperCase();
}
