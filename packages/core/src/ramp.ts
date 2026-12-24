import { callService, timeZone } from "./service-client.ts";

export interface RampCoin {
  id: string;
  ticker: string;
  network: string;
  name: string;
  memo: boolean;
}

export interface RampOptions {
  fiats: { code: string; name: string }[];
  coins: RampCoin[];
}

export interface RampQuote {
  pay: string;
  fiat: string;
  coin: RampCoin;
  /** What arrives, with every fee already taken out. */
  receive: string;
  serviceFeePercent: string;
  /** The card page will show another coin and another address than the buyer's. */
  cardPageDiffers: boolean;
  min: string | null;
  max: string | null;
}

export type PurchaseStatus = "paying" | "buying" | "done" | "refunded" | "failed" | "expired";

export interface PurchaseState {
  id: string;
  status: PurchaseStatus;
  checkoutUrl: string;
  payoutTxid: string | null;
}

const SILENCE = "The card purchase service did not answer. Try again in a minute.";

export interface RampStatus {
  buy: boolean;
  swap: boolean;
  /** They work, but not for people in this visitor's country. */
  elsewhere: boolean;
}

export interface SwapQuote {
  from: RampCoin;
  to: RampCoin;
  send: string;
  /** What arrives, with every fee already taken out. */
  receive: string;
  serviceFeePercent: string;
  min: string | null;
  max: string | null;
}

export type SwapStatus = "waiting" | "converting" | "done" | "refunded" | "failed" | "expired";

export interface SwapState {
  id: string;
  status: SwapStatus;
  deposit: string;
  depositMemo: string | null;
  send: string;
  receive: string;
  from: string;
  to: string;
  payoutTxid?: string | null;
}

export async function rampStatus(api: string): Promise<RampStatus> {
  try {
    const status = await callService<{ buy?: boolean; swap?: boolean; reason?: string }>(`${api}/v1/ramp/status`, {}, SILENCE);
    return { buy: status.buy === true, swap: status.swap === true, elsewhere: status.reason === "country" };
  } catch {
    return { buy: false, swap: false, elsewhere: false };
  }
}

export function swapCoins(api: string): Promise<{ coins: RampCoin[] }> {
  return callService(`${api}/v1/ramp/swap/coins`, {}, SILENCE);
}

export function swapQuote(api: string, from: string, to: string, amount: string): Promise<SwapQuote> {
  return callService(`${api}/v1/ramp/swap/quote?${new URLSearchParams({ from, to, amount })}`, {}, SILENCE);
}

export function startSwap(api: string, request: { from: string; to: string; amount: string; address: string; refund: string; memo?: string | undefined }): Promise<SwapState> {
  return callService(`${api}/v1/ramp/swaps`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...request, timeZone: timeZone() }) }, SILENCE);
}

export function swapState(api: string, id: string): Promise<SwapState> {
  return callService(`${api}/v1/ramp/swaps/${encodeURIComponent(id)}`, {}, SILENCE);
}

export function rampOptions(api: string, fiat = "USD"): Promise<RampOptions> {
  return callService(`${api}/v1/ramp/options?fiat=${encodeURIComponent(fiat.toLowerCase())}`, {}, SILENCE);
}

export function rampQuote(api: string, fiat: string, amount: string, to: string): Promise<RampQuote> {
  const query = new URLSearchParams({ fiat: fiat.toLowerCase(), amount, to });
  return callService(`${api}/v1/ramp/quote?${query}`, {}, SILENCE);
}

export function startPurchase(api: string, request: { fiat: string; amount: string; to: string; address: string; memo?: string | undefined; refund?: string | undefined }): Promise<PurchaseState & { receive: string }> {
  return callService(`${api}/v1/ramp/purchases`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ...request, fiat: request.fiat.toLowerCase(), timeZone: timeZone() }) }, SILENCE);
}

export function purchaseState(api: string, id: string): Promise<PurchaseState> {
  return callService(`${api}/v1/ramp/purchases/${encodeURIComponent(id)}`, {}, SILENCE);
}
