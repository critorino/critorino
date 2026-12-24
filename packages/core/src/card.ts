import type { CardFeePayer } from "./paylink.ts";
import { callService } from "./service-client.ts";

export interface CardFee {
  party: string;
  percent: string;
  note?: string;
}

export interface CardMethod {
  id: string;
  minimum: string;
  available: boolean;
  /** False when the provider asks for the email itself, so nobody writes it twice. */
  email?: boolean;
}

export const CARD_METHOD_NAMES: Record<string, string> = {
  card: "Card",
  applepay: "Apple Pay",
  googlepay: "Google Pay",
  paypal: "PayPal",
  venmo: "Venmo",
  cashapp: "Cash App",
  coinbase: "Coinbase account",
  robinhood: "Robinhood",
  binance: "Binance account",
  blockchaincom: "Blockchain.com account",
};

export interface CardQuote {
  amount: string;
  payer: CardFeePayer;
  charge: string;
  merchantReceives: string;
  currency: "USD";
  payout: string;
  minimum: string;
  fees: CardFee[];
  methods?: CardMethod[];
  verification: string;
}

export interface CardSessionRequest {
  payout: string;
  amount: string;
  payer: CardFeePayer;
  email?: string;
  method?: string;
}

export interface CardSession {
  id: string;
  checkoutUrl: string;
  depositAddress: string;
  charge: string;
  merchantReceives: string;
  expiresAt: number;
}

export type CardStatus = "created" | "paid" | "underpaid" | "expired";

export interface CardSessionState {
  id: string;
  status: CardStatus;
  charge: string;
  received: string | null;
  txid: string | null;
}

export function serviceFeePercent(quote: CardQuote): string {
  return quote.fees.find((fee) => fee.party !== "Card provider")?.percent ?? "";
}

const call = <T>(url: string, init?: RequestInit): Promise<T> => callService<T>(url, init, "The card service did not answer. Try again, or pay with crypto.");

export function cardQuote(api: string, amount: string, payer: CardFeePayer): Promise<CardQuote> {
  return call(`${api}/v1/card/quote?amount=${encodeURIComponent(amount)}&payer=${payer}`);
}

export function startCardSession(api: string, request: CardSessionRequest): Promise<CardSession> {
  return call(`${api}/v1/card/sessions`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(request) });
}

export function cardSessionState(api: string, id: string): Promise<CardSessionState> {
  return call(`${api}/v1/card/sessions/${encodeURIComponent(id)}`);
}
