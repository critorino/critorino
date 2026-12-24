import { toAtomic } from "@critorino/core/amounts";
import { purchaseState, rampQuote, rampStatus, startPurchase, type RampQuote } from "@critorino/core/ramp";
import { decimalsFor, type Network } from "@critorino/core/networks";
import type { CoinId, NetworkId } from "@critorino/core/paylink";
import { qrToSvg } from "@critorino/core/receipt";
import { ServiceError } from "@critorino/core/service-client";
import { startSwap, swapCoins, swapQuote, swapState, type SwapCoins, type SwapSession, type SwapStatus } from "@critorino/core/swap";

import { byId, copyText, toast, typedAmount } from "../../lib/dom.ts";
import { aMoment } from "../../lib/poll.ts";
import { qrMatrix } from "../../lib/qr.ts";
import { fillFees } from "../../lib/summary.ts";
import { ctx, isOpenConsole } from "../context.ts";
import { addressesFor } from "../scan.ts";

const CARD_KEY = "critorino.console.card";
const SWAP_KEY = "critorino.console.swap";
const POLL_MS = 30_000;
const BUY_MESSAGES: Record<string, string> = {
  paying: "Waiting for the card payment on the provider's page.",
  buying: "Card payment received. Buying your coins and sending them to your address.",
  done: "Done. The coins are on their way to your address; refresh to see them.",
  refunded: "The purchase was refunded.",
  failed: "The purchase could not be completed. Keep the reference and contact support.",
  expired: "This purchase expired before it was paid.",
};
const SWAP_MESSAGES: Record<SwapStatus, string> = {
  waiting: "Waiting for your deposit.",
  confirming: "Deposit seen. Waiting for confirmations.",
  sending: "Converting and sending to your address.",
  done: "Done. The USDT is at your address; refresh to see it.",
  expired: "This deposit address expired. Start another swap.",
  refunded: "The conversion failed and your coin was sent to your refund address.",
  problem: "The conversion needs attention. Keep the swap id and contact support.",
};

let offer: SwapCoins | null = null;
let timer: number | undefined;
/** Each goes up with every change of its own form, so that a late price is recognised. */
let buyTurn = 0;
let swapTurn = 0;

const input = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);
const select = (id: string): HTMLSelectElement => byId<HTMLSelectElement>(id);

function network(id: string): Network | undefined {
  return ctx().networks.find((entry) => entry.id === id);
}

function ownAddress(networkId: string, indexField: string): string | null {
  const keys = ctx().vault.data.keys;
  const chosen = network(networkId);
  const index = Number(input(indexField).value.trim() || "0");
  if (!keys || !chosen || !Number.isSafeInteger(index) || index < 0) return null;
  return addressesFor(keys, chosen, index, 1)[0]?.address ?? null;
}

function stored<T>(key: string): T | null {
  try {
    return JSON.parse(window.localStorage.getItem(key) ?? "null") as T | null;
  } catch {
    return null;
  }
}

function viewOpen(): boolean {
  return !document.querySelector<HTMLElement>('[data-view="exchange"]')?.hidden;
}

let rampOn = false;

function services(): { ramp: string | null; swap: string | null; reason: string | null } {
  const { env, rampApi, swapApi } = ctx();
  if (env !== "mainnet") return { ramp: null, swap: null, reason: "Buying and swapping work with mainnet keys only." };
  return { ramp: rampOn ? rampApi : null, swap: swapApi, reason: null };
}

const BUY_COINS: readonly { id: string; network: string; label: string }[] = [
  { id: "btc:btc", network: "BITCOIN", label: "BTC on Bitcoin" },
  { id: "eth:eth", network: "ETHEREUM", label: "ETH on Ethereum" },
  { id: "usdt:eth", network: "ETHEREUM", label: "USDT on Ethereum" },
  { id: "usdc:eth", network: "ETHEREUM", label: "USDC on Ethereum" },
  { id: "eth:base", network: "BASE", label: "ETH on Base" },
  { id: "eth:arbitrum", network: "ARBITRUM", label: "ETH on Arbitrum" },
  { id: "usdc:arbitrum", network: "ARBITRUM", label: "USDC on Arbitrum" },
  { id: "pol:matic", network: "POLYGON", label: "POL on Polygon" },
  { id: "bnb-bsc:bsc", network: "BNB", label: "BNB on BNB Smart Chain" },
  { id: "usdt:bsc", network: "BNB", label: "USDT on BNB Smart Chain" },
  { id: "usdt:trx", network: "TRON", label: "USDT on TRON" },
  { id: "sol:sol", network: "SOLANA", label: "SOL on Solana" },
  { id: "usdc:sol", network: "SOLANA", label: "USDC on Solana" },
  { id: "xmr:xmr", network: "MONERO", label: "XMR on Monero" },
];

let buyQuote: RampQuote | null = null;
/** What the prices on screen, or on their way, are for. Balances that arrive draw this screen again, and those prices still stand. */
let buyAsked = "";
let swapAsked = "";

function buyChoice() {
  return BUY_COINS.find((coin) => coin.id === select("buy-coin").value) ?? null;
}

function fillBuyChoices(): void {
  const keys = ctx().vault.data.keys;
  const usable = BUY_COINS.filter((coin) => {
    const chosen = network(coin.network);
    return Boolean(keys && chosen && addressesFor(keys, chosen, 0, 1).length);
  });
  const field = select("buy-coin");
  if (field.options.length !== usable.length) field.replaceChildren(...usable.map((coin) => new Option(coin.label, coin.id)));
}

function refreshBuy(): void {
  fillBuyChoices();
  const coin = buyChoice();
  byId("buy-address").textContent = (coin && ownAddress(coin.network, "buy-index")) ?? "No address for that number";
  const api = services().ramp;
  const amount = typedAmount("buy-amount");
  const asked = `${api}|${coin?.id}|${amount}`;
  if (asked === buyAsked) return;
  buyAsked = asked;
  buyQuote = null;
  const turn = ++buyTurn;
  if (!api || !coin || !/^\d{1,6}(\.\d{1,2})?$/.test(amount)) {
    byId("buy-quote").textContent = "Enter an amount in dollars, as in 100.";
    byId("buy-fees").hidden = true;
    return;
  }
  byId("buy-quote").textContent = "Getting a price...";
  aMoment().then(() => (turn === buyTurn ? rampQuote(api, "USD", amount, coin.id) : null)).then((quote) => {
    if (!quote || turn !== buyTurn) return;
    buyQuote = quote;
    const cardPage = quote.cardPageDiffers ? " The card page shows another coin and the exchange service's address, which is normal." : "";
    byId("buy-quote").textContent = `About ${quote.receive} ${quote.coin.ticker.toUpperCase()}. The final amount is set when the payment completes.${cardPage}`;
    fillFees(byId("buy-lines"), quote.serviceFeePercent, "Service fee", ["Card provider's fee", "Exchange and network fees"], "In the price");
    byId("buy-fees").hidden = false;
  }).catch((error: unknown) => {
    if (turn !== buyTurn) return;
    buyAsked = "";
    byId("buy-quote").textContent = error instanceof Error ? error.message : String(error);
    byId("buy-fees").hidden = true;
  });
}

/** While a card payment is not finished its page can be opened again, instead of starting another. */
function offerCardPage(url: string | null): void {
  const link = byId<HTMLAnchorElement>("buy-open");
  link.hidden = !url;
  if (url) link.href = url;
  byId("buy-start").hidden = Boolean(url);
}

async function startBuy(event: Event): Promise<void> {
  event.preventDefault();
  const api = services().ramp;
  const error = byId("buy-error");
  error.textContent = "";
  const coin = buyChoice();
  const address = coin ? ownAddress(coin.network, "buy-index") : null;
  if (!api || !coin || !address) return void (error.textContent = "There is no address for that number on that network.");
  if (!buyQuote) return void (error.textContent = "Wait for the price, or check the amount.");
  const refund = ownAddress("TRON", "buy-index");
  const button = byId<HTMLButtonElement>("buy-start");
  button.disabled = true;
  try {
    const started = await startPurchase(api, { fiat: "USD", amount: typedAmount("buy-amount"), to: coin.id, address, refund: refund ?? undefined });
    window.localStorage.setItem(CARD_KEY, JSON.stringify({ id: started.id }));
    offerCardPage(started.checkoutUrl);
    byId("buy-status").textContent = "Finish on the provider's page. This view checks the purchase every 30 seconds.";
  } catch (problem) {
    error.textContent = problem instanceof Error ? problem.message : String(problem);
  } finally {
    button.disabled = false;
  }
}

function fillSwapChoices(): void {
  if (!offer) return;
  const from = select("cswap-from");
  if (!from.options.length) {
    from.replaceChildren(new Option("Choose a coin", ""), ...offer.coins.map((coin) => new Option(`${coin.name} (${coin.ticker.toUpperCase()}${coin.network && !/^main/i.test(coin.network) ? `, ${coin.network}` : ""})`, coin.id)));
  }
  const keys = ctx().vault.data.keys;
  const outputs = offer.outputs.filter((output) => {
    const chosen = network(output.split(":")[0] ?? "");
    return Boolean(keys && chosen && addressesFor(keys, chosen, 0, 1).length);
  });
  const to = select("cswap-to");
  if (to.options.length !== outputs.length) {
    to.replaceChildren(...outputs.map((output) => {
      const [networkId, coin] = output.split(":");
      return new Option(`${coin} on ${network(networkId ?? "")?.label ?? networkId}`, output);
    }));
  }
}

function swapTarget(): { network: NetworkId; coin: CoinId; amount: string } | null {
  const [networkId, coin] = select("cswap-to").value.split(":") as [NetworkId, CoinId];
  const chosen = network(networkId);
  const amount = typedAmount("cswap-amount");
  if (!chosen || !coin || !/^\d+(\.\d+)?$/.test(amount)) return null;
  try {
    return { network: networkId, coin, amount: toAtomic(amount, decimalsFor(chosen, coin)).toString() };
  } catch {
    return null;
  }
}

function refreshSwap(): void {
  fillSwapChoices();
  const [networkId] = select("cswap-to").value.split(":");
  byId("cswap-address").textContent = ownAddress(networkId ?? "", "cswap-index") ?? "No address for that number";
  const api = services().swap;
  const from = select("cswap-from").value;
  const target = swapTarget();
  const asked = `${api}|${from}|${JSON.stringify(target)}`;
  if (asked === swapAsked) return;
  swapAsked = asked;
  const turn = ++swapTurn;
  if (!api || !from || !target) {
    byId("cswap-quote").textContent = "Pick a coin and an amount to see the price.";
    return;
  }
  byId("cswap-quote").textContent = "Getting a price...";
  aMoment().then(() => (turn === swapTurn ? swapQuote(api, from, target) : null)).then((quote) => {
    if (quote && turn === swapTurn) byId("cswap-quote").textContent = `You send ${quote.pay} ${quote.from.ticker.toUpperCase()} and receive ${quote.receive} ${quote.coin}. The price includes the conversion's costs.`;
  }).catch((error: unknown) => {
    if (turn !== swapTurn) return;
    swapAsked = "";
    byId("cswap-quote").textContent = error instanceof Error ? error.message : String(error);
  });
}

function showDeposit(session: SwapSession): void {
  byId("swap-fields").hidden = true;
  byId("cswap-deposit").hidden = false;
  byId("cswap-pay").textContent = `Send ${session.pay} ${session.from.ticker.toUpperCase()}`;
  byId("cswap-deposit-address").textContent = session.depositAddress;
  byId("cswap-qr").innerHTML = qrToSvg(qrMatrix(session.paymentUri || session.depositAddress), { size: 168 });
  byId("cswap-expiry").textContent = `Send before ${new Date(session.expiresAt).toLocaleTimeString()}. Swap id ${session.id}.`;
  byId("cswap-status").textContent = SWAP_MESSAGES[session.status];
}

async function startSwapFlow(event: Event): Promise<void> {
  event.preventDefault();
  const api = services().swap;
  const error = byId("cswap-error");
  error.textContent = "";
  const target = swapTarget();
  const from = select("cswap-from").value;
  const payout = ownAddress(target?.network ?? "", "cswap-index");
  const refund = input("cswap-refund").value.trim();
  if (!api || !target || !from) return void (error.textContent = "Pick a coin and an amount.");
  if (!payout) return void (error.textContent = "There is no address for that number on that network.");
  if (!refund) return void (error.textContent = "Enter a refund address for the coin you send, so a failed conversion can come back to you.");
  const button = byId<HTMLButtonElement>("cswap-start");
  button.disabled = true;
  try {
    const session = await startSwap(api, { ...target, from, payout, refund });
    window.localStorage.setItem(SWAP_KEY, JSON.stringify(session));
    showDeposit(session);
  } catch (problem) {
    error.textContent = problem instanceof Error ? problem.message : String(problem);
  } finally {
    button.disabled = false;
  }
}

function resetSwap(): void {
  window.localStorage.removeItem(SWAP_KEY);
  byId("swap-fields").hidden = false;
  byId("cswap-deposit").hidden = true;
  refreshSwap();
}

const forgotten = (error: unknown): boolean => error instanceof ServiceError && error.status === 404;

async function poll(): Promise<void> {
  if (!isOpenConsole() || !viewOpen()) return;
  const { ramp, swap } = services();
  const cardSession = stored<{ id: string }>(CARD_KEY);
  if (ramp && cardSession) {
    try {
      const state = await purchaseState(ramp, cardSession.id);
      byId("buy-status").textContent = [BUY_MESSAGES[state.status], state.payoutTxid ? `Transaction ${state.payoutTxid}.` : "", `Reference ${state.id}.`].filter(Boolean).join(" ");
      offerCardPage(state.status === "paying" ? state.checkoutUrl : null);
      if (["done", "refunded", "failed", "expired"].includes(state.status)) window.localStorage.removeItem(CARD_KEY);
    } catch (error) {
      if (forgotten(error)) window.localStorage.removeItem(CARD_KEY);
      byId("buy-status").textContent = forgotten(error) ? "" : "Could not reach the card service. Trying again shortly.";
      if (forgotten(error)) offerCardPage(null);
    }
  }
  const swapSession = stored<SwapSession>(SWAP_KEY);
  if (swap && swapSession) {
    try {
      const state = await swapState(swap, swapSession.id);
      byId("cswap-status").textContent = SWAP_MESSAGES[state.status];
    } catch (error) {
      if (forgotten(error)) return resetSwap();
      byId("cswap-status").textContent = "Could not reach the conversion service. Trying again shortly.";
    }
  }
}

export function bindExchange(): void {
  byId("buy-form").addEventListener("submit", (event) => void startBuy(event));
  for (const id of ["buy-amount", "buy-index"]) input(id).addEventListener("input", refreshBuy);
  select("buy-coin").addEventListener("change", refreshBuy);
  byId("swap-form").addEventListener("submit", (event) => void startSwapFlow(event));
  for (const id of ["cswap-amount", "cswap-index"]) input(id).addEventListener("input", refreshSwap);
  for (const id of ["cswap-from", "cswap-to"]) select(id).addEventListener("change", refreshSwap);
  byId("cswap-new").addEventListener("click", resetSwap);
  byId("cswap-copy").addEventListener("click", async () => toast((await copyText(byId("cswap-deposit-address").textContent ?? "")) ? "Address copied." : "Copying failed."));
}

export async function renderExchange(): Promise<void> {
  const rampApi = ctx().rampApi;
  const status = rampApi && ctx().env === "mainnet" ? await rampStatus(rampApi) : null;
  rampOn = status?.buy === true;
  const { ramp, swap, reason } = services();
  byId("buy-off").hidden = Boolean(ramp);
  byId("buy-off").textContent = reason ?? (status?.elsewhere ? "Buying crypto with a card is not offered in your country, because the service that sells it accepts nobody there." : "Buying crypto by card is not available right now.");
  byId("buy-fields").hidden = !ramp;
  byId("swap-off").hidden = Boolean(swap);
  byId("swap-off").textContent = reason ?? "Swaps are switched off on this server.";
  byId("swap-fields").hidden = !swap;
  refreshBuy();
  if (swap && !offer) {
    swapCoins(swap).then((coins) => {
      offer = coins;
      refreshSwap();
    }).catch(() => {
      byId("swap-off").hidden = false;
      byId("swap-off").textContent = "The conversion service did not answer. Try again later.";
    });
  } else refreshSwap();
  const pending = stored<SwapSession>(SWAP_KEY);
  if (pending && swap) showDeposit(pending);
  window.clearInterval(timer);
  timer = window.setInterval(() => void poll(), POLL_MS);
  void poll();
}
