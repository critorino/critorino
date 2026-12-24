import { carries, networksFor, type ChainEnv, type Network } from "@critorino/core/networks";
import { COIN_RAILS, type CoinId, type NetworkId } from "@critorino/core/paylink";

import { ask, isLiveKey, type AskOptions } from "../lib/hosted-api.ts";

export type Kind = "once" | "subscription" | "credits";
export interface Rail { network: NetworkId; coin: CoinId; address?: string }
export interface Product {
  id: string;
  kind: Kind;
  name: string;
  description: string | null;
  image: string | null;
  price: string;
  months: number | null;
  credits: number | null;
  accept: Rail[];
  card: "seller" | "customer" | null;
  delivers: string | null;
  archived: boolean;
  page: string;
}
export interface Account {
  label: string | null;
  brand: { name: string; color: string | null; hasLogo: boolean; halted: boolean } | null;
  reportCurrency: string | null;
  domain: string | null;
}
export interface License {
  active: boolean;
  until: string | null;
  customers: { serving: number; free: number };
  sale: { terms: { months: number; priceUsd: string }[] } | null;
  includes: { payouts: boolean; ownAddress: boolean };
}
export interface Finding { code: string; level: "ok" | "advice" | "problem"; found: string; fix: string | null }
export interface Payment {
  id: string;
  reference: string;
  status: string;
  amount: string;
  currency: string;
  description: string | null;
  createdAt: string;
  checkoutUrl: string | null;
}
type Stock = Partial<Record<NetworkId, { available: number; busy: number; used: number }>>;

const COINS: readonly CoinId[] = ["USDC", "USDT", "ETH", "BTC", "SOL", "BNB"];
const KIND_OF: Record<string, string> = { EVM: "EVM", BITCOIN: "BITCOIN", TRON: "TRON" };

/** Everything the page knows about the open shop. */
export class Desk {
  readonly key: string;
  readonly live: boolean;
  readonly env: ChainEnv;
  readonly networks: Network[];
  account!: Account;
  stock!: Stock;
  masters!: { id: string; kind: string }[];
  products!: Product[];
  license!: License;
  card: { available: boolean; serviceFeePercent?: string | null; minimumUsd?: string | null } = { available: false };

  constructor(key: string) {
    this.key = key;
    this.live = isLiveKey(key);
    this.env = this.live ? "mainnet" : "testnet";
    this.networks = networksFor(this.env).filter((network) => network.kind !== "MONERO");
  }

  ask<T>(path: string, options: Omit<AskOptions, "token"> = {}): Promise<T> {
    return ask<T>(path, { ...options, token: this.key });
  }

  async load(): Promise<void> {
    const [account, pools, masters, products, license] = await Promise.all([
      this.ask<Account>("merchant"), this.ask<{ pools: Stock }>("addresses"), this.ask<{ data: { id: string; kind: string }[] }>("watch-keys"),
      this.ask<{ data: Product[] }>("products"), this.ask<License>("license"),
    ]);
    Object.assign(this, { account, stock: pools.pools, masters: masters.data, products: products.data, license });
    if (this.live) void this.ask<{ card: Desk["card"] }>("services").then(({ card }) => { this.card = card; }).catch(() => undefined);
  }

  network(id: string): Network | undefined {
    return this.networks.find((network) => network.id === id);
  }

  label(id: string): string {
    return this.network(id)?.label ?? id;
  }

  /** Networks where this shop has somewhere to be paid. */
  open(network: Network): boolean {
    return this.masters.some((master) => master.kind === KIND_OF[network.kind]) || (this.stock[network.id as NetworkId]?.available ?? 0) + (this.stock[network.id as NetworkId]?.busy ?? 0) > 0;
  }

  /** What customers could pay with, dollar coins first. */
  rails(): Rail[] {
    return COINS.flatMap((coin) => this.networks.filter((network) => this.open(network) && COIN_RAILS[coin].includes(network.id as NetworkId) && carries(network, coin)).map((network) => ({ network: network.id as NetworkId, coin })));
  }
}

export const railKey = (rail: Rail): string => `${rail.network}:${rail.coin}`;
