export type ChainEnv = "mainnet" | "testnet";
export type ChainKind = "EVM" | "BITCOIN" | "TRON" | "SOLANA" | "MONERO";
export type WatchKey = "evmXpub" | "tronXpub" | "btcXpub" | "solAddresses" | "monero";

export interface Explorer {
  name: string;
  address: string;
  tx: string;
}

export interface Network {
  id: string;
  kind: ChainKind;
  key: WatchKey;
  label: string;
  chainId: number | null;
  nativeAssets: string[];
  assets: string[];
  recoveryOnly: boolean;
  /** Payments can be received and seen here, but not sent, and no balance is read. */
  receiveOnly: boolean;
  tokens: Record<string, string>;
  tokenDecimals: Record<string, number>;
  rpcUrls: string[];
  historyApi: string | null;
  explorer: Explorer | null;
}

export interface NetworkOverrides {
  rpcUrls?: Record<string, string[]>;
  tokens?: Record<string, Record<string, string>>;
}

export const ASSET_DECIMALS: Readonly<Record<string, number>> = { BTC: 8, ETH: 18, POL: 18, BNB: 18, SOL: 9, TRX: 6, USDC: 6, USDT: 6, XMR: 12 };

export const PRICE_IDS: Readonly<Record<string, string>> = {
  BTC: "bitcoin", ETH: "ethereum", USDT: "tether", USDC: "usd-coin", TRX: "tron", POL: "polygon-ecosystem-token", BNB: "binancecoin", SOL: "solana", XMR: "monero",
};

interface Definition {
  kind: ChainKind;
  label: [string, string];
  chainId?: [number, number];
  nativeAssets: string[];
  assets: string[];
  recoveryOnly?: boolean;
  receiveOnly?: boolean;
  mainnetOnly?: boolean;
  tokens: [Record<string, string>, Record<string, string>];
  tokenDecimals?: Record<string, number>;
  rpcUrls: [string[], string[]];
  historyApi: [string | null, string | null];
  explorer: [Explorer, Explorer];
}

const explorer = (name: string, base: string, address = "/address/{a}", tx = "/tx/{t}"): Explorer => ({ name, address: `${base}${address}`, tx: `${base}${tx}` });

const DEFINITIONS: Record<string, Definition> = {
  BITCOIN: {
    kind: "BITCOIN",
    label: ["Bitcoin", "Bitcoin Testnet4"],
    nativeAssets: ["BTC"],
    assets: ["BTC"],
    tokens: [{}, {}],
    rpcUrls: [["https://mempool.space", "https://blockstream.info"], ["https://mempool.space/testnet4"]],
    historyApi: [null, null],
    explorer: [
      { name: "Blockchain.com", address: "https://www.blockchain.com/explorer/addresses/btc/{a}", tx: "https://www.blockchain.com/explorer/transactions/btc/{t}" },
      explorer("mempool.space", "https://mempool.space/testnet4"),
    ],
  },
  ETHEREUM: {
    kind: "EVM",
    label: ["Ethereum", "Ethereum Sepolia"],
    chainId: [1, 11155111],
    nativeAssets: ["ETH"],
    assets: ["ETH", "USDC", "USDT"],
    tokens: [
      { USDC: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", USDT: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
      { USDC: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238" },
    ],
    rpcUrls: [["https://ethereum-rpc.publicnode.com", "https://eth.drpc.org"], ["https://ethereum-sepolia-rpc.publicnode.com", "https://sepolia.drpc.org"]],
    historyApi: ["https://eth.blockscout.com", "https://eth-sepolia.blockscout.com"],
    explorer: [explorer("Etherscan", "https://etherscan.io"), explorer("Etherscan", "https://sepolia.etherscan.io")],
  },
  BASE: {
    kind: "EVM",
    label: ["Base", "Base Sepolia"],
    chainId: [8453, 84532],
    nativeAssets: ["ETH"],
    assets: ["USDC"],
    tokens: [
      { USDC: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", USDT: "0xfde4C96c8593536E31F229EA8f37b2ADa2699bb2" },
      { USDC: "0x036CbD53842c5426634e7929541eC2318f3dCF7e" },
    ],
    rpcUrls: [["https://base-rpc.publicnode.com", "https://mainnet.base.org"], ["https://base-sepolia-rpc.publicnode.com", "https://sepolia.base.org"]],
    historyApi: ["https://base.blockscout.com", "https://base-sepolia.blockscout.com"],
    explorer: [explorer("Basescan", "https://basescan.org"), explorer("Blockscout", "https://base-sepolia.blockscout.com")],
  },
  ARBITRUM: {
    kind: "EVM",
    label: ["Arbitrum One", "Arbitrum Sepolia"],
    chainId: [42161, 421614],
    nativeAssets: ["ETH"],
    assets: ["USDC"],
    tokens: [
      { USDC: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", USDT: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9" },
      { USDC: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d" },
    ],
    rpcUrls: [["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"], ["https://arbitrum-sepolia-rpc.publicnode.com", "https://sepolia-rollup.arbitrum.io/rpc"]],
    historyApi: ["https://arbitrum.blockscout.com", "https://arbitrum-sepolia.blockscout.com"],
    explorer: [explorer("Arbiscan", "https://arbiscan.io"), explorer("Arbiscan", "https://sepolia.arbiscan.io")],
  },
  POLYGON: {
    kind: "EVM",
    label: ["Polygon", "Polygon Amoy"],
    chainId: [137, 80002],
    nativeAssets: ["POL"],
    assets: ["USDC"],
    tokens: [
      { USDC: "0x3c499c542cEF5E3811e1192ce70d8cC03d5c3359", USDT: "0xc2132D05D31c914a87C6611C10748AEb04B58e8F" },
      { USDC: "0x41E94Eb019C0762f9Bfcf9Fb1E58725BfB0e7582" },
    ],
    rpcUrls: [["https://polygon-bor-rpc.publicnode.com", "https://polygon.drpc.org"], ["https://polygon-amoy-bor-rpc.publicnode.com", "https://polygon-amoy.drpc.org"]],
    historyApi: ["https://polygon.blockscout.com", null],
    explorer: [explorer("Polygonscan", "https://polygonscan.com"), explorer("Polygonscan", "https://amoy.polygonscan.com")],
  },
  TRON: {
    kind: "TRON",
    label: ["TRON", "TRON Nile"],
    nativeAssets: ["TRX"],
    assets: ["USDT"],
    tokens: [{ USDT: "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t" }, { USDT: "TXYZopYRdj2D9XRtbG411XZZ3kM5VkAeBf" }],
    rpcUrls: [["https://api.trongrid.io"], ["https://nile.trongrid.io"]],
    historyApi: [null, null],
    explorer: [
      explorer("Tronscan", "https://tronscan.org", "/#/address/{a}", "/#/transaction/{t}"),
      explorer("Tronscan", "https://nile.tronscan.org", "/#/address/{a}", "/#/transaction/{t}"),
    ],
  },
  BNB: {
    kind: "EVM",
    label: ["BNB Smart Chain", "BNB Smart Chain Testnet"],
    chainId: [56, 97],
    nativeAssets: ["BNB"],
    assets: ["BNB", "USDC", "USDT"],
    tokens: [{ USDC: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", USDT: "0x55d398326f99059fF775485246999027B3197955" }, {}],
    tokenDecimals: { USDC: 18, USDT: 18 },
    rpcUrls: [["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.bnbchain.org"], ["https://bsc-testnet-rpc.publicnode.com", "https://data-seed-prebsc-1-s1.bnbchain.org:8545"]],
    historyApi: [null, null],
    explorer: [explorer("BscScan", "https://bscscan.com"), explorer("BscScan", "https://testnet.bscscan.com")],
  },
  SOLANA: {
    kind: "SOLANA",
    label: ["Solana", "Solana Devnet"],
    nativeAssets: ["SOL"],
    assets: ["SOL", "USDC", "USDT"],
    tokens: [
      { USDC: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", USDT: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB" },
      { USDC: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU" },
    ],
    rpcUrls: [["https://solana-rpc.publicnode.com", "https://api.mainnet-beta.solana.com"], ["https://api.devnet.solana.com"]],
    historyApi: [null, null],
    explorer: [
      explorer("Solscan", "https://solscan.io", "/account/{a}", "/tx/{t}"),
      explorer("Solscan", "https://solscan.io", "/account/{a}?cluster=devnet", "/tx/{t}?cluster=devnet"),
    ],
  },
  MONERO: {
    kind: "MONERO",
    // No public test node answers a browser.
    mainnetOnly: true,
    receiveOnly: true,
    label: ["Monero", "Monero"],
    nativeAssets: ["XMR"],
    assets: ["XMR"],
    tokens: [{}, {}],
    // Nodes that let web pages read them. Every payment is asked of two (docs/chains/monero.md).
    rpcUrls: [["https://xmr-node.cakewallet.com:18081", "https://node.monerosafe.com", "https://xmr1.doggett.tech:18089", "https://node.xmr.surf", "https://xmr.unshakled.net"], []],
    historyApi: [null, null],
    // An address shows nothing to anyone but its owner, so there is only a page for a transaction.
    explorer: [{ name: "xmrchain", address: "", tx: "https://xmrchain.net/tx/{t}" }, { name: "xmrchain", address: "", tx: "" }],
  },
};

const WATCH_KEYS: Record<ChainKind, WatchKey> = { EVM: "evmXpub", TRON: "tronXpub", BITCOIN: "btcXpub", SOLANA: "solAddresses", MONERO: "monero" };

export function networksFor(env: ChainEnv, overrides: NetworkOverrides = {}): Network[] {
  const slot = env === "mainnet" ? 0 : 1;
  return Object.entries(DEFINITIONS)
    .filter(([, definition]) => slot === 0 || !definition.mainnetOnly)
    .map(([id, definition]) => ({
      id,
      kind: definition.kind,
      key: WATCH_KEYS[definition.kind],
      label: definition.label[slot],
      chainId: definition.chainId?.[slot] ?? null,
      nativeAssets: [...definition.nativeAssets],
      assets: [...definition.assets],
      recoveryOnly: definition.recoveryOnly ?? false,
      receiveOnly: definition.receiveOnly ?? false,
      tokens: { ...definition.tokens[slot], ...overrides.tokens?.[id] },
      tokenDecimals: { ...definition.tokenDecimals },
      rpcUrls: overrides.rpcUrls?.[id]?.length ? [...overrides.rpcUrls[id]] : [...definition.rpcUrls[slot]],
      historyApi: definition.historyApi[slot],
      explorer: definition.explorer[slot],
    }));
}

export function decimalsFor(network: Network, asset: string): number {
  const decimals = network.tokenDecimals[asset] ?? ASSET_DECIMALS[asset];
  if (decimals === undefined) throw new RangeError(`No decimals are known for ${asset}.`);
  return decimals;
}

export function carries(network: Network, asset: string): boolean {
  return network.nativeAssets.includes(asset) || Boolean(network.tokens[asset]);
}

export function sellableNetworks(networks: readonly Network[]): Network[] {
  return networks.filter((network) => !network.recoveryOnly && network.assets.length > 0);
}

export function explorerLink(network: Network, kind: "address" | "tx", value: string): string | null {
  const template = network.explorer?.[kind];
  return template ? template.replace(kind === "address" ? "{a}" : "{t}", encodeURIComponent(value)) : null;
}
