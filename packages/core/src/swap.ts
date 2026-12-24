import type { CoinId, NetworkId } from "./paylink.ts";
import { callService, timeZone } from "./service-client.ts";

export interface SwapCoin {
  id: string;
  name: string;
  ticker: string;
  network: string;
  minutes: number | null;
}

export interface SwapCoins {
  coins: SwapCoin[];
  outputs: string[];
}

export interface SwapTarget {
  network: NetworkId;
  coin: CoinId;
  amount: string;
}

export interface SwapQuote {
  from: SwapCoin;
  pay: string;
  receive: string;
  coin: CoinId;
  network: NetworkId;
}

export interface SwapSession {
  id: string;
  from: SwapCoin;
  pay: string;
  depositAddress: string;
  paymentUri: string;
  expiresAt: number;
  status: SwapStatus;
}

export type SwapStatus = "waiting" | "confirming" | "sending" | "done" | "expired" | "refunded" | "problem";

export interface SwapState {
  id: string;
  status: SwapStatus;
  expiresAt: number;
  payoutTxid: string | null;
  explorer: string | null;
}

const call = <T>(url: string, init?: RequestInit): Promise<T> => callService<T>(url, init, "The conversion service did not answer. Try again, or pay with a listed coin.");

export function swapCoins(api: string): Promise<SwapCoins> {
  return call(`${api}/v1/swap/coins`);
}

export function swapQuote(api: string, from: string, target: SwapTarget): Promise<SwapQuote> {
  const query = new URLSearchParams({ from, network: target.network, coin: target.coin, amount: target.amount });
  return call(`${api}/v1/swap/quote?${query}`);
}

export function startSwap(api: string, request: SwapTarget & { from: string; payout: string; refund: string }): Promise<SwapSession> {
  return call(`${api}/v1/swap/sessions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...request, timeZone: timeZone() }) });
}

export function swapState(api: string, id: string): Promise<SwapState> {
  return call(`${api}/v1/swap/sessions/${encodeURIComponent(id)}`);
}
