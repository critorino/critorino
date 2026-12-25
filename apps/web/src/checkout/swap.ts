import { toAtomic } from "@critorino/core/amounts";
import { decimalsFor, type Network } from "@critorino/core/networks";
import { acceptsConversions, type CoinId, type NetworkId, type PaymentPayload } from "@critorino/core/paylink";
import { qrToSvg } from "@critorino/core/receipt";
import { startSwap, swapCoins, swapQuote, swapState, type SwapCoin, type SwapCoins, type SwapState, type SwapTarget } from "@critorino/core/swap";
import { knownNetwork } from "@critorino/core/network-names";
import { helpLink, HOSTED_SWAP_API } from "@critorino/core/services";

import { bindCopy } from "../lib/copy.ts";
import { byId } from "../lib/dom.ts";
import { poll, unhurried } from "../lib/poll.ts";
import { qrMatrix } from "../lib/qr.ts";
import { dressSelects } from "../lib/select.ts";
import { remember, remembered, type Memory } from "./memory.ts";


export interface SwapContext {
  api: string;
  payload: PaymentPayload;
  networks: Network[];
  spanish: boolean;
  t: (text: string) => string;
  f: (text: string, values: Record<string, string | number>) => string;
  due: (coin: CoinId) => Promise<string>;
  onDone: (state: SwapState, target: SwapTarget) => void;
  /** Whether a conversion is under way. The link's own deadline does not end it. */
  onBusy: (busy: boolean) => void;
}

type Stored = NonNullable<Memory["swap"]>;

const place = (coin: SwapCoin): string => (/^main(net)?$/i.test(coin.network) ? coin.name : knownNetwork(coin.network) ?? coin.network);
let offered: Promise<SwapCoins | null> | null = null;
let current: { context: SwapContext; target: SwapTarget } | null = null;
let stopFollowing: (() => void) | null = null;

export function swapOffer(api: string | null, payload: PaymentPayload): Promise<SwapCoins | null> {
  if (!api || payload.c !== "mainnet" || !acceptsConversions(payload)) return Promise.resolve(null);
  offered ??= swapCoins(api).catch(() => null);
  return offered;
}

export function swapOutputs(payload: PaymentPayload, offer: SwapCoins, networks: Network[]): { network: NetworkId; coin: CoinId }[] {
  return offer.outputs.flatMap((output) => {
    const [network, coin] = output.split(":") as [NetworkId, CoinId];
    const info = networks.find((item) => item.id === network);
    const accepted = !payload.k || payload.k === coin;
    const pinned = !payload.n || payload.n === network;
    return payload.r[network] && info && accepted && pinned && (info.tokens[coin] || info.nativeAssets.includes(coin)) ? [{ network, coin }] : [];
  });
}

function setStatus(text: string | null): void {
  const node = byId("swap-status");
  node.hidden = !text;
  node.textContent = text ?? "";
}

/** Goes up when the step opens or closes, so that a price still on its way does not open it again. */
let openings = 0;

function stop(): void {
  stopFollowing?.();
  stopFollowing = null;
}

async function targetFor(context: SwapContext, output: { network: NetworkId; coin: CoinId }): Promise<SwapTarget> {
  const network = context.networks.find((item) => item.id === output.network);
  if (!network) throw new Error("Unknown network.");
  const amount = await context.due(output.coin);
  return { network: output.network, coin: output.coin, amount: toAtomic(amount, decimalsFor(network, output.coin)).toString() };
}

/** Without an offer it only shows a conversion already under way. */
export async function openSwap(context: SwapContext, offer: SwapCoins | null): Promise<boolean> {
  stop();
  const { t } = context;
  const pending = remembered(context.payload)?.swap;
  if (pending) {
    openings += 1;
    current = { context, target: pending.target };
    showDeposit(context, pending);
    return true;
  }
  const first = offer && swapOutputs(context.payload, offer, context.networks)[0];
  if (!first) return false;
  const select = byId<HTMLSelectElement>("swap-from");
  select.replaceChildren(
    new Option(t("Choose the coin you hold"), ""),
    ...offer.coins.map((coin) => {
      const ticker = coin.ticker.toUpperCase();
      const option = new Option(`${coin.name} (${ticker})${place(coin) === coin.name ? "" : ` on ${coin.network}`}`, coin.id);
      option.dataset["title"] = ticker;
      option.dataset["detail"] = place(coin) === coin.name ? coin.name : `${coin.name}, ${place(coin)}`;
      return option;
    }),
  );
  dressSelects(byId("swap-form"), t);
  byId("swap-quote").textContent = "";
  byId("swap-error").textContent = "";
  byId("swap-form").hidden = false;
  byId("swap-deposit").hidden = true;
  setStatus(null);
  const opened = ++openings;
  let target: SwapTarget;
  try {
    target = await targetFor(context, first);
  } catch (error) {
    if (opened === openings) byId("swap-error").textContent = t(error instanceof Error ? error.message : String(error));
    return true;
  }
  if (opened !== openings) return false;
  current = { context, target };
  return true;
}

function showDeposit(context: SwapContext, saved: Stored): void {
  const { f } = context;
  const { session, target } = saved;
  byId("swap-form").hidden = true;
  byId("swap-deposit").hidden = false;
  byId("swap-pay").textContent = `${session.pay} ${session.from.ticker}`;
  byId("swap-address").textContent = session.depositAddress;
  byId("swap-qr").innerHTML = qrToSvg(qrMatrix(session.paymentUri || session.depositAddress), { size: 216 });
  const open = byId<HTMLAnchorElement>("swap-open");
  open.hidden = !session.paymentUri;
  if (session.paymentUri) open.href = session.paymentUri;
  const minutes = Math.max(0, Math.round((session.expiresAt - Date.now()) / 60_000));
  byId("swap-expiry").textContent = f("Send {amount} {ticker} on {network} within {minutes} minutes. Sending a different coin or amount can delay or lose the payment.", {
    amount: session.pay, ticker: session.from.ticker, network: place(session.from), minutes,
  });
  if (current) current.target = target;
  context.onBusy(true);
  follow(context, saved);
}

const MESSAGES: Record<string, string> = {
  waiting: "Waiting for your payment. This page checks every 30 seconds.",
  confirming: "Your payment arrived. Waiting for it to confirm on its network.",
  sending: "Converting and sending to the seller.",
  expired: "This conversion expired before a payment arrived. If you already sent it, it is returned to your refund address.",
  refunded: "The conversion could not finish, so your coins were sent back to your refund address.",
  problem: "The conversion needs a manual check. Keep this page and contact the seller with your order reference.",
};

function follow(context: SwapContext, saved: Stored): void {
  const { t, f } = context;
  const showState = (status: string): void => {
    // Once the deposit was seen, the address and amount go: nobody should pay twice.
    byId("swap-instructions").hidden = status !== "waiting";
    const link = status === "problem" ? helpLink(context.api, HOSTED_SWAP_API, "conversion", saved.session.id, context.spanish) : null;
    const help = byId<HTMLAnchorElement>("swap-help");
    help.hidden = !link;
    if (link) help.href = link;
    setStatus(link ? f("The conversion is on hold for a manual check. The seller cannot see it; our support can. Your reference is {id}.", { id: saved.session.id }) : t(MESSAGES[status] ?? MESSAGES["waiting"] ?? ""));
  };
  showState(saved.session.status);
  stop();
  stopFollowing = poll(async () => {
    const state = await swapState(context.api, saved.session.id);
    if (state.status === "done") {
      context.onDone(state, saved.target);
      return true;
    }
    showState(state.status);
    if (state.status !== "expired" && state.status !== "refunded") return false;
    remember(context.payload, { swap: undefined });
    context.onBusy(false);
    byId("swap-again").hidden = false;
    return true;
  }, unhurried);
}

export function closeSwap(): void {
  openings += 1;
  stop();
  current = null;
}

export function bindSwap(): void {
  byId<HTMLSelectElement>("swap-from").addEventListener("change", async (event) => {
    if (!current) return;
    const { context, target } = current;
    const choice = event.target as HTMLSelectElement;
    const from = choice.value;
    const quote = byId("swap-quote");
    byId("swap-error").textContent = "";
    quote.textContent = "";
    if (!from) return;
    quote.textContent = context.t("Getting a price...");
    try {
      const priced = await swapQuote(context.api, from, target);
      if (choice.value !== from) return;
      quote.textContent = context.f("You send {pay} {ticker}. The seller receives {receive} {coin} on {network}.", {
        pay: priced.pay, ticker: priced.from.ticker, receive: priced.receive, coin: priced.coin, network: context.networks.find((item) => item.id === priced.network)?.label ?? priced.network,
      });
    } catch (error) {
      if (choice.value !== from) return;
      quote.textContent = "";
      byId("swap-error").textContent = context.t(error instanceof Error ? error.message : String(error));
    }
  });
  byId("swap-start").addEventListener("click", async () => {
    if (!current) return;
    const { context, target } = current;
    const from = byId<HTMLSelectElement>("swap-from").value;
    const error = byId("swap-error");
    error.textContent = "";
    if (!from) {
      error.textContent = context.t("Choose the coin you hold.");
      return;
    }
    const refund = byId<HTMLInputElement>("swap-refund").value.trim();
    if (!refund) {
      error.textContent = context.t("Enter a refund address for the coin you send, so a failed conversion can be returned.");
      return;
    }
    const button = byId<HTMLButtonElement>("swap-start");
    button.disabled = true;
    try {
      const session = await startSwap(context.api, { ...target, from, payout: context.payload.r[target.network] ?? "", refund });
      remember(context.payload, { swap: { session, target }, card: undefined, started: undefined, outcome: undefined });
      showDeposit(context, { session, target });
    } catch (problem) {
      error.textContent = context.t(problem instanceof Error ? problem.message : String(problem));
    } finally {
      button.disabled = false;
    }
  });
  byId("swap-again").addEventListener("click", () => {
    if (!current) return;
    byId("swap-again").hidden = true;
    byId("swap-form").hidden = false;
    byId("swap-deposit").hidden = true;
    setStatus(null);
  });
  document.querySelectorAll<HTMLButtonElement>("[data-swap-copy]").forEach((button) => {
    bindCopy(button, () => (button.dataset["swapCopy"] === "amount" ? (byId("swap-pay").textContent ?? "").split(" ")[0] ?? "" : byId("swap-address").textContent ?? ""), {
      get done() { return current?.context.t("Copied.") ?? "Copied."; },
      get failed() { return current?.context.t("Copying failed. Select the text instead.") ?? "Copying failed."; },
    });
  });
}
