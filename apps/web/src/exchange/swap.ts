import { qrToSvg } from "@critorino/core/receipt";
import { ServiceError } from "@critorino/core/service-client";
import { startSwap, swapCoins, swapQuote, swapState, type RampStatus, type SwapQuote, type SwapState } from "@critorino/core/ramp";

import { createCoinPicker, type CoinPicker, type PickerCoin } from "../lib/coin-picker.ts";
import { networkName } from "@critorino/core/network-names";
import { bindCopy } from "../lib/copy.ts";
import { byId, complain, formReady, glideTo, typedAmount } from "../lib/dom.ts";
import { explain, f, t } from "../lib/page-language.ts";
import { qrMatrix } from "../lib/qr.ts";
import { aMoment, poll, unhurried } from "../lib/poll.ts";
import { rememberExchange } from "../lib/recent.ts";
import { forget, keep, recall } from "../lib/store.ts";
import { estimate, fillFees, fillSteps, markProgress } from "../lib/summary.ts";
import { ownAddress, type OwnAddress, type OwnWallet } from "./own-address.ts";

const PENDING_KEY = "critorino.swap.pending";
const AMOUNT = /^\d{1,12}(\.\d{1,18})?$/;
const FINAL = ["done", "refunded", "failed", "expired"];

const input = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);
let api: string | null = null;
let remember = false;
let payout: OwnAddress | null = null;
let refund: OwnAddress | null = null;
let from: CoinPicker;
let to: CoinPicker;
let quote: SwapQuote | null = null;
let token = 0;
let stopFollowing = (): void => {};

const unit = (coin: PickerCoin | null | undefined): string => (coin ? coin.ticker.toUpperCase() : "");

function render(): void {
  const source = from.value();
  const target = to.value();
  byId("swap-memo-field").hidden = !target?.memo;
  byId("swap-address-label").textContent = target ? f("Your {coin} address on {network}", { coin: unit(target), network: networkName(target.network) }) : t("Your address for the coin you get");
  byId("swap-refund-label").textContent = source ? f("Your {coin} refund address on {network}", { coin: unit(source), network: networkName(source.network) }) : t("Your refund address for the coin you send");
  const approx = quote ? `\u2248 ${estimate(quote.receive)} ${unit(target)}` : "-";
  const receive = byId("swap-receive");
  receive.textContent = quote ? `\u2248 ${estimate(quote.receive)}` : "\u2248 0";
  receive.toggleAttribute("data-empty", !quote);
  byId("swap-bar-amount").textContent = approx;
  byId("swap-recap").toggleAttribute("data-empty", !quote);
  byId("swap-recap-get").textContent = approx;
  byId("swap-recap-rate").textContent = quote && Number(quote.send) > 0 ? `1 ${unit(source)} \u2248 ${estimate(String(Number(quote.receive) / Number(quote.send)))} ${unit(target)}` : "";
  fillFees(byId("swap-lines"), quote?.serviceFeePercent, t("Service fee"), [t("Exchange and network fees")], t("In the rate"));
  fillSteps(byId("swap-route"), [
    f("You send {coin} to a one-time deposit address.", { coin: unit(source) || t("your coin") }),
    t("The exchange service converts it when it arrives, at the rate of that moment, and holds it only while it does."),
    f("{coin} is sent straight to your wallet.", { coin: unit(target) || t("The new coin") }),
  ]);
  markProgress(byId("swap-form"), { amount: Boolean(quote), wallets: input("swap-address").value.trim().length > 20 && input("swap-refund").value.trim().length > 20 });
}

function coinsChanged(): void {
  payout?.offer(to.value());
  refund?.offer(from.value());
  void refreshQuote();
}

async function refreshQuote(): Promise<void> {
  const source = from.value();
  const target = to.value();
  const amount = typedAmount("swap-amount");
  const note = byId("swap-quote-note");
  note.removeAttribute("data-tone");
  quote = null;
  // Also when nothing is asked: a price on its way must not fill a form that has changed.
  const mine = ++token;
  if (!api || !source || !target || !AMOUNT.test(amount) || Number(amount) <= 0) {
    note.textContent = !source || !target ? t("Pick both coins to see the rate.") : t("Enter the amount you send, as in 100 or 0.5.");
    render();
    return;
  }
  note.textContent = t("Getting a rate...");
  await aMoment();
  if (mine !== token) return;
  try {
    const next = await swapQuote(api, source.id, target.id, amount);
    if (mine !== token) return;
    quote = next;
    note.textContent = t("An estimate, not a promise. The rate moves, and yours is set when your deposit arrives: a little more or less than this.");
    byId("swap-limits").textContent = next.min
      ? f(next.max ? "Minimum {min}, maximum {max}." : "Minimum {min}.", { min: `${estimate(next.min, 6)} ${unit(source)}`, max: estimate(next.max ?? "0", 6) })
      : "";
  } catch (error) {
    if (mine !== token) return;
    note.textContent = explain(error);
    note.dataset["tone"] = "error";
  }
  render();
}

function trackStates(status: string): string[] {
  if (status === "waiting") return ["now", "", ""];
  if (status === "converting") return ["done", "now", ""];
  if (status === "done") return ["done", "done", "done"];
  if (status === "refunded") return ["done", "bad", ""];
  if (status === "failed") return ["done", "bad", ""];
  return ["bad", "", ""];
}

function showDeposit(state: SwapState): void {
  for (const id of ["swap-off", "swap-grid", "swap-bar"]) byId(id).hidden = true;
  byId("swap-deposit").hidden = false;
  const [fromTicker = "", fromNetwork = ""] = state.from.split(":");
  const [toTicker = ""] = state.to.split(":");
  byId("deposit-amount").textContent = `${state.send} ${fromTicker.toUpperCase()}`;
  byId("deposit-address-label").textContent = f("To this {coin} address on {network}", { coin: fromTicker.toUpperCase(), network: networkName(fromNetwork) });
  byId("deposit-address").textContent = state.deposit;
  byId("deposit-qr").innerHTML = qrToSvg(qrMatrix(state.deposit), { size: 208 });
  byId("deposit-memo-field").hidden = !state.depositMemo;
  byId("deposit-memo").textContent = state.depositMemo ?? "";
  byId("deposit-get").textContent = f("You get about {amount}, at the rate when your deposit arrives. Send from a wallet you control.", { amount: `${estimate(state.receive)} ${toTicker.toUpperCase()}` });
  byId("deposit-ref").textContent = f("Reference {id}. Keep it if you need support.", { id: state.id });
  const messages: Record<string, string> = {
    refunded: t("The swap could not finish. Your coins went back to your refund address."),
    failed: t("The swap could not finish. Contact support with the reference below."),
    expired: t("No deposit arrived in time. This address is closed; start a new swap."),
  };
  fillSteps(byId("deposit-track"), [
    t("Waiting for your deposit"),
    messages[state.status] ?? t("Converting your coins"),
    state.payoutTxid ? f("Sent to your wallet. Transaction {id}", { id: state.payoutTxid }) : t("Sent to your wallet"),
  ], trackStates(state.status));
}

function follow(id: string): void {
  const service = api;
  if (!service) return;
  stopFollowing();
  stopFollowing = poll(async () => {
    let state;
    try {
      state = await swapState(service, id);
    } catch (error) {
      if (!(error instanceof ServiceError) || error.status !== 404) return false;
      showForm();
      return true;
    }
    showDeposit(state);
    if (FINAL.includes(state.status)) forget(PENDING_KEY);
    return FINAL.includes(state.status);
  }, unhurried);
}

async function submit(event: Event): Promise<void> {
  event.preventDefault();
  const error = byId("swap-error");
  error.textContent = "";
  const source = from.value();
  const target = to.value();
  if (!api || !source || !target) return void complain(error, t("Pick both coins first."));
  if (!quote) return void complain(error, t("Wait for the rate, or check the amount."));
  if (!input("swap-refund").value.trim()) return void complain(error, t("Enter your refund address, so the coins can come back if the swap cannot finish."));
  const buttons = [byId<HTMLButtonElement>("swap-submit"), byId<HTMLButtonElement>("swap-bar-submit")];
  buttons.forEach((button) => { button.disabled = true; });
  try {
    const state = await startSwap(api, {
      from: source.id,
      to: target.id,
      amount: typedAmount("swap-amount"),
      address: input("swap-address").value.trim(),
      refund: input("swap-refund").value.trim(),
      memo: input("swap-memo").value.trim() || undefined,
    });
    keep(PENDING_KEY, state.id);
    if (remember) rememberExchange("swap", state.id, f("{from} to {to}", { from: unit(source), to: unit(target) }), `${state.send} ${unit(source)}`);
    showDeposit(state);
    follow(state.id);
    glideTo(byId("swap-deposit"), "start");
  } catch (problem) {
    complain(error, explain(problem));
  } finally {
    buttons.forEach((button) => { button.disabled = false; });
  }
}

/** Back to the form, leaving behind the swap that was on screen. */
function showForm(): void {
  stopFollowing();
  forget(PENDING_KEY);
  byId("swap-deposit").hidden = true;
  byId("swap-grid").hidden = false;
  byId("swap-bar").hidden = false;
}

function flip(): void {
  const source = from.value();
  const target = to.value();
  from.set(target?.id ?? null);
  to.set(source?.id ?? null);
  byId("swap-flip").classList.toggle("is-flipped");
  input("swap-refund").value = "";
  input("swap-address").value = "";
  coinsChanged();
}

export interface SwapStart {
  from: string;
  to: string;
  amount: string;
}

export interface SwapForm {
  /** Shows the form, or `reason` in its place when nothing can be swapped. */
  open(api: string | null, status: RampStatus, reason?: string): Promise<void>;
  /** Starts with these coins, leaving behind the swap that was on screen. */
  begin(start: SwapStart): void;
  /** The wallet or its keys changed. */
  refreshOwn(): void;
}

export function mountSwap(place: { remember: boolean; wallet?: OwnWallet }, params = new URLSearchParams()): SwapForm {
  remember = place.remember;
  if (params.get("amount")) input("swap-amount").value = params.get("amount") ?? "";
  if (params.get("address")) input("swap-address").value = params.get("address") ?? "";
  if (place.wallet) {
    payout = ownAddress(input("swap-address"), place.wallet, render);
    refund = ownAddress(input("swap-refund"), place.wallet, render);
  }
  // A swap in progress takes the place of the form as soon as it answers.
  if (recall<string>(PENDING_KEY)) byId("swap-grid").hidden = true;
  from = createCoinPicker(byId("swap-from"), { label: t("Coin you send"), onChange: coinsChanged });
  to = createCoinPicker(byId("swap-to"), { label: t("Coin you get"), onChange: coinsChanged });
  input("swap-amount").addEventListener("input", () => void refreshQuote());
  for (const id of ["swap-address", "swap-refund"]) input(id).addEventListener("input", render);
  byId("swap-flip").addEventListener("click", flip);
  byId("swap-form").addEventListener("submit", (event) => void submit(event));
  byId("deposit-new").addEventListener("click", showForm);
  for (const button of Array.from(byId("swap-deposit").querySelectorAll<HTMLButtonElement>("[data-copy]"))) {
    bindCopy(button, byId(button.dataset["copy"] ?? ""), { done: t("Copied."), failed: t("Copying failed.") });
  }
  const off = (): void => {
    byId("swap-off").hidden = false;
    for (const id of ["swap-grid", "swap-bar"]) byId(id).hidden = true;
  };
  return {
    async open(service, status, reason) {
      api = service;
      if (!api || !status.swap) {
        if (reason) byId("swap-off").textContent = reason;
        else if (status.elsewhere) byId("swap-off").textContent = t("Swaps are not offered in your country, because the service that makes them accepts nobody there. You can still be paid in crypto with a payment link.");
        return off();
      }
      byId("swap-off").hidden = true;
      const pending = recall<string>(PENDING_KEY);
      if (typeof pending === "string") follow(pending);
      try {
        const { coins } = await swapCoins(api);
        from.setCoins(coins);
        to.setCoins(coins);
      } catch (error) {
        if (byId("swap-deposit").hidden) off();
        throw error;
      }
      from.set(params.get("from") ?? "btc:btc");
      to.set(params.get("to") ?? (place.wallet ? "usdt:trx" : "xmr:xmr"));
      if (!pending) showForm();
      formReady("swap");
      render();
      coinsChanged();
    },
    begin(start) {
      showForm();
      from.set(start.from);
      to.set(start.to);
      input("swap-amount").value = start.amount;
      coinsChanged();
    },
    refreshOwn() {
      if (!api) return;
      payout?.offer(to.value());
      refund?.offer(from.value());
    },
  };
}
