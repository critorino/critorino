import { ServiceError } from "@critorino/core/service-client";
import { purchaseState, rampOptions, rampQuote, startPurchase, swapQuote, type RampQuote, type RampStatus } from "@critorino/core/ramp";

import { createCoinPicker, currencySymbol, type CoinPicker, type PickerCoin } from "../lib/coin-picker.ts";
import { networkName } from "@critorino/core/network-names";
import { byId, complain, formReady, framed, typedAmount } from "../lib/dom.ts";
import { explain, f, moneyLocale, t } from "../lib/page-language.ts";
import { aMoment, poll, unhurried } from "../lib/poll.ts";
import { rememberExchange } from "../lib/recent.ts";
import { forget, keep, recall } from "../lib/store.ts";
import { estimate, fillFees, fillSteps, markProgress } from "../lib/summary.ts";
import { ownAddress, type OwnAddress, type OwnWallet } from "./own-address.ts";

const PENDING_KEY = "critorino.buy.pending";
const NEXT_KEY = "critorino.buy.next";
const AMOUNT = /^\d{1,6}(\.\d{1,2})?$/;
const MESSAGES: Record<string, string> = {
  paying: t("Waiting for the card payment on the provider's page."),
  buying: t("Card payment received. Buying your coins and sending them to your wallet."),
  done: t("Done. The coins are on their way to your wallet."),
  refunded: t("The purchase was refunded."),
  failed: t("The purchase could not be completed. Keep this reference and contact support."),
  expired: t("This purchase expired before it was paid."),
};

/** The card does not buy these. The buyer gets another coin in their own wallet first, one that pays its own network fees, and swaps it. */
const TWO_STEPS: readonly PickerCoin[] = [
  { id: "btc:btc", ticker: "btc", network: "btc", name: "Bitcoin", memo: false },
  { id: "xmr:xmr", ticker: "xmr", network: "xmr", name: "Monero", memo: false },
];
const FIRST_STEP = ["ltc:ltc", "sol:sol"];

interface Price extends RampQuote {
  /** What the card buys, when that is only the first step. */
  firstStep?: string;
}
export interface Next {
  from: string;
  to: string;
  name: string;
  amount: string;
}

export interface BuyHome {
  /** Keeps the purchase in the list of this device's first screen. */
  remember: boolean;
  /** The console's wallet. There, the card page opens beside the console, so that it stays unlocked. */
  wallet?: OwnWallet;
  /** Takes the second step without leaving the page. */
  swapNext?: (next: Next) => void;
}

const input = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);
let api: string | null = null;
let home: BuyHome = { remember: false };
let mine: OwnAddress | null = null;
let picker: CoinPicker;
let fiatPicker: CoinPicker;
const fiatCode = (): string => fiatPicker.value()?.ticker.toUpperCase() ?? "USD";
let quote: Price | null = null;
let first: PickerCoin | null = null;
let inTwoSteps = new Set<string>();
const needsSwap = (coin: PickerCoin | null): boolean => coin !== null && inTwoSteps.has(coin.id);
/** What the card pays for, and the kind of address it needs. */
const bought = (): PickerCoin | null => (needsSwap(picker.value()) ? first : picker.value());
let token = 0;

function render(): void {
  const wanted = picker.value();
  const coin = bought();
  const fiat = fiatCode();
  byId("buy-memo-field").hidden = !coin?.memo;
  byId("buy-address-label").textContent = coin ? f("Your {coin} address on {network}", { coin: coin.ticker.toUpperCase(), network: networkName(coin.network) }) : t("Your wallet address");
  const approx = quote ? `\u2248 ${estimate(quote.receive)} ${quote.coin.ticker.toUpperCase()}` : "-";
  const receive = byId("buy-receive");
  receive.textContent = quote ? `\u2248 ${estimate(quote.receive)}` : "\u2248 0";
  receive.toggleAttribute("data-empty", !quote);
  byId("buy-bar-amount").textContent = approx;
  const amount = typedAmount("buy-amount");
  byId("buy-recap").toggleAttribute("data-empty", !quote);
  byId("buy-recap-get").textContent = approx;
  byId("buy-recap-pay").textContent = AMOUNT.test(amount) ? f("for {amount}", { amount: `${amount} ${fiat}` }) : "";
  fillFees(byId("buy-lines"), quote?.serviceFeePercent, t("Service fee"), [t("Card provider's fee"), t("Exchange and network fees")], t("In the price"));
  fillSteps(byId("buy-route"), [
    // A careful buyer who meets an address that is not theirs, with no warning, stops there or disputes the charge.
    quote?.cardPageDiffers
      ? t("You pay by card on the card provider's page. You will see another coin and the exchange service's address there, which is normal.")
      : t("You pay by card on the card provider's page."),
    f("Your {coin} are bought when the payment completes, at the price of that moment.", { coin: coin ? coin.ticker.toUpperCase() : t("coins") }),
    wanted && needsSwap(wanted) ? f("They arrive in your own wallet, and you change them into {coin} on the Swap page.", { coin: wanted.name }) : t("They are sent straight to your wallet."),
  ]);
  markProgress(byId("buy-form"), { amount: Boolean(quote), wallet: input("buy-address").value.trim().length > 20 });
}

async function priceOf(api: string, fiat: string, amount: string, coin: PickerCoin): Promise<Price> {
  if (!needsSwap(coin) || !first) return rampQuote(api, fiat, amount, coin.id);
  const card = await rampQuote(api, fiat, amount, first.id);
  const swap = await swapQuote(api, first.id, coin.id, card.receive);
  return { ...card, coin: { ...card.coin, id: coin.id, ticker: coin.ticker, network: coin.network, name: coin.name }, receive: swap.receive, serviceFeePercent: swap.serviceFeePercent, firstStep: card.receive };
}

const money = (value: string): string => Number(value).toLocaleString(moneyLocale, { maximumFractionDigits: 2, minimumFractionDigits: Number(value) % 1 ? 2 : 0 });

function coinChanged(): void {
  mine?.offer(bought());
  void refreshQuote();
}

async function refreshQuote(): Promise<void> {
  const coin = picker.value();
  const amount = typedAmount("buy-amount");
  const fiat = fiatCode();
  const note = byId("buy-quote-note");
  note.removeAttribute("data-tone");
  quote = null;
  // Also when nothing is asked: a price on its way must not fill a form that has changed.
  const mine = ++token;
  if (!api || !coin || !AMOUNT.test(amount)) {
    note.textContent = !coin ? t("Pick a coin to see the price.") : t("Enter the amount to pay, as in 100 or 100.50.");
    render();
    return;
  }
  note.textContent = t("Getting a price...");
  await aMoment();
  if (mine !== token) return;
  try {
    const next = await priceOf(api, fiat, amount, coin);
    if (mine !== token) return;
    quote = next;
    note.textContent = next.firstStep && first
      ? f("{coin} takes two steps: your card buys {first} for your own wallet, and then you swap it. This estimate covers both, at current prices.", { coin: coin.name, first: first.name })
      : t("An estimate, not a promise. The price is set when your card payment completes, so you may receive a little more or less.");
    if (next.min && next.max) byId("buy-limits").textContent = f("From {min} to {max} per purchase.", { min: money(next.min), max: `${money(next.max)} ${next.fiat}` });
  } catch (error) {
    if (mine !== token) return;
    note.textContent = explain(error);
    note.dataset["tone"] = "error";
  }
  render();
}

async function submit(event: Event): Promise<void> {
  event.preventDefault();
  const error = byId("buy-error");
  error.textContent = "";
  const wanted = picker.value();
  const coin = bought();
  if (!api || !coin || !wanted) return void complain(error, t("Pick a coin first."));
  if (!quote) return void complain(error, t("Wait for the price, or check the amount."));
  const buttons = [byId<HTMLButtonElement>("buy-submit"), byId<HTMLButtonElement>("buy-bar-submit")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const started = await startPurchase(api, {
      fiat: fiatCode(),
      amount: typedAmount("buy-amount"),
      to: coin.id,
      address: input("buy-address").value.trim(),
      memo: input("buy-memo").value.trim() || undefined,
    });
    keep(PENDING_KEY, started.id);
    if (quote.firstStep) keep(NEXT_KEY, { from: coin.id, to: wanted.id, name: wanted.name, amount: quote.firstStep } satisfies Next);
    else forget(NEXT_KEY);
    if (home.remember) rememberExchange("purchase", started.id, coin.ticker.toUpperCase(), `${typedAmount("buy-amount")} ${fiatCode()}`);
    if (home.wallet || framed()) follow();
    else window.location.assign(started.checkoutUrl);
  } catch (problem) {
    complain(error, explain(problem));
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

/** While a card payment is not finished its page can be opened again, instead of starting another. */
function offerCardPage(url: string | null): void {
  for (const id of ["buy-open", "buy-bar-open"]) {
    const link = byId<HTMLAnchorElement>(id);
    link.hidden = !url;
    if (url) link.href = url;
  }
  for (const id of ["buy-submit", "buy-bar-submit"]) byId(id).hidden = Boolean(url);
}

function offerNext(): void {
  const next = recall<Next>(NEXT_KEY);
  if (!next) return;
  const link = byId<HTMLAnchorElement>("buy-next");
  link.href = `swap#${new URLSearchParams({ from: next.from, to: next.to, amount: next.amount })}`;
  link.textContent = f("Step 2: change it into {coin}", { coin: next.name });
  const { swapNext } = home;
  if (swapNext) link.onclick = (event) => { event.preventDefault(); swapNext(next); };
  link.hidden = false;
}

let stopFollowing = (): void => {};

function follow(): void {
  const service = api;
  const id = recall<string>(PENDING_KEY);
  if (!service || typeof id !== "string") return forget(PENDING_KEY);
  stopFollowing();
  stopFollowing = poll(async () => {
    let state;
    try {
      state = await purchaseState(service, id);
    } catch (error) {
      if (!(error instanceof ServiceError) || error.status !== 404) return false;
      forget(PENDING_KEY);
      offerCardPage(null);
      return true;
    }
    const sent = state.payoutTxid ? ` ${f("Transaction {id}.", { id: state.payoutTxid })}` : "";
    byId("buy-status").textContent = `${MESSAGES[state.status] ?? ""}${sent} ${f("Reference {id}.", { id: state.id })}`;
    offerCardPage(state.status === "paying" ? state.checkoutUrl : null);
    if (state.status === "done") offerNext();
    if (!["done", "refunded", "failed", "expired"].includes(state.status)) return false;
    forget(PENDING_KEY);
    return true;
  }, unhurried);
}

export interface BuyForm {
  /** Shows the form, or `reason` in its place when nothing can be bought. */
  open(api: string | null, status: RampStatus, reason?: string): Promise<void>;
  /** The wallet or its keys changed. */
  refreshOwn(): void;
}

export function mountBuy(place: BuyHome, params = new URLSearchParams()): BuyForm {
  home = place;
  if (params.get("address")) input("buy-address").value = params.get("address") ?? "";
  if (params.get("amount")) input("buy-amount").value = params.get("amount") ?? "";
  if (place.wallet) mine = ownAddress(input("buy-address"), place.wallet, render);
  picker = createCoinPicker(byId("buy-coin"), { label: t("Coin to buy"), onChange: coinChanged, tag: (coin) => (needsSwap(coin) ? t("2 steps") : networkName(coin.network)) });
  fiatPicker = createCoinPicker(byId("buy-fiat"), {
    label: t("Currency you pay in"),
    onChange: () => void refreshQuote(),
    popular: ["usd", "eur", "gbp", "cad", "aud", "mxn", "brl", "cop"],
    search: t("Search currencies"),
    detail: (fiat) => fiat.name,
    tag: () => null,
    symbol: (fiat) => currencySymbol(fiat.ticker),
  });
  input("buy-amount").addEventListener("input", () => void refreshQuote());
  input("buy-address").addEventListener("input", render);
  byId("buy-form").addEventListener("submit", (event) => void submit(event));
  // Also when the browser brings the page back whole, as after the card page.
  window.addEventListener("pageshow", (event) => { if (event.persisted) follow(); });

  const show = (visible: boolean): void => {
    byId("buy-off").hidden = visible;
    byId("buy-grid").hidden = !visible;
    byId("buy-bar").hidden = !visible;
  };
  return {
    async open(service, status, reason) {
      api = service;
      if (!api || !status.buy) {
        if (reason) byId("buy-off").textContent = reason;
        else if (status.elsewhere) byId("buy-off").textContent = t("Buying crypto with a card is not offered in your country, because the service that sells it accepts nobody there. You can still be paid in crypto with a payment link.");
        return show(false);
      }
      try {
        const options = await rampOptions(api);
        first = FIRST_STEP.map((id) => options.coins.find((coin) => coin.id === id)).find(Boolean) ?? null;
        const extra = status.swap && first ? TWO_STEPS.filter((coin) => !options.coins.some(({ id }) => id === coin.id)) : [];
        inTwoSteps = new Set(extra.map(({ id }) => id));
        picker.setCoins([...options.coins, ...extra]);
        picker.set(params.get("coin") ?? (place.wallet ? "btc:btc" : null));
        fiatPicker.setCoins(options.fiats.map((fiat) => ({ id: fiat.code.toLowerCase(), ticker: fiat.code, network: "", name: fiat.name, memo: false })));
        const wanted = (params.get("fiat") ?? "usd").toLowerCase();
        fiatPicker.set(options.fiats.some((fiat) => fiat.code.toLowerCase() === wanted) ? wanted : "usd");
      } catch (error) {
        show(false);
        throw error;
      }
      show(true);
      formReady("buy");
      render();
      coinChanged();
      follow();
    },
    refreshOwn() {
      if (api) mine?.offer(bought());
    },
  };
}
