import { CARD_METHOD_NAMES, cardQuote, cardSessionState, serviceFeePercent, startCardSession, type CardQuote, type CardSessionState } from "@critorino/core/card";
import { acceptsCards, cardAmount, type CardFeePayer, type PaymentPayload } from "@critorino/core/paylink";
import { helpLink, HOSTED_CARD_API } from "@critorino/core/services";

import { byId, framed } from "../lib/dom.ts";
import { coinIcon, icon } from "../lib/icons.ts";
import { choiceButton } from "./choice.ts";
import { poll } from "../lib/poll.ts";
import type { SiteConfig } from "../lib/site.ts";
import { remember, remembered } from "./memory.ts";

const MINUTE = 60_000;
/** Often while people type a card number, seldom once an identity check may be taking its time. */
const pause = (elapsed: number): number | null => (elapsed < 5 * MINUTE ? 8_000 : elapsed < 45 * MINUTE ? 20_000 : elapsed < 6 * 60 * MINUTE ? MINUTE : null);

export interface CardContext {
  api: string;
  payload: PaymentPayload;
  spanish: boolean;
  t: (text: string) => string;
  f: (text: string, values: Record<string, string | number>) => string;
  onPaid: (state: CardSessionState) => void;
  /** Whether a payment is on its way there. The link's own deadline does not end it. */
  onBusy: (busy: boolean) => void;
}

let stopWatch: (() => void) | null = null;

export function cardApiFor(payload: PaymentPayload, site: SiteConfig | null): string | null {
  if (!site?.cardApi || !acceptsCards(payload) || payload.c !== "mainnet") return null;
  return payload.a != null || payload.k === "USDC" ? site.cardApi : null;
}

function renderQuote(context: CardContext, quote: CardQuote): void {
  const { t, f } = context;
  byId("card-charge").textContent = `$${quote.charge}`;
  // How much the seller pays for a card is between them and the service. The customer needs the figure only when it is in their total.
  const lines = (quote.payer as CardFeePayer) === "c"
    ? [f("Includes a {percent}% service fee.", { percent: serviceFeePercent(quote) }), t("The seller receives it as USDC on Polygon.")]
    : [t("The seller covers the service fee.")];
  byId("card-fees").replaceChildren(...lines.map((line) => Object.assign(document.createElement("li"), { textContent: line })));
}

/** The methods that need an email here. A service that does not say needs it always. */
let emailFor: ReadonlySet<string> | null = null;
const needsEmail = (): boolean => emailFor?.has(chosenMethod()) ?? true;
const showEmail = (): void => { byId("card-email-field").hidden = byId("card-start").hidden || !needsEmail(); };

const deviceOffers = (method: string): boolean => method !== "applepay" || "ApplePaySession" in window;

function renderMethods(context: CardContext, quote: CardQuote): void {
  const { t, f } = context;
  const methods = (quote.methods ?? []).filter((method) => CARD_METHOD_NAMES[method.id] && deviceOffers(method.id));
  const field = byId("card-methods-field");
  field.hidden = methods.length < 2;
  const buttons = methods.map((method) => {
    const name = CARD_METHOD_NAMES[method.id] ?? method.id;
    const button = choiceButton("card-method", method.id, method.id === "card" ? t(name) : name, method.available ? "" : f("From {amount}", { amount: `$${method.minimum}` }), method.id === "card" ? coinIcon("CARD") : icon("treasury", "coin-icon"));
    const input = button.querySelector("input");
    if (input && !method.available) input.disabled = true;
    return button;
  });
  byId("card-methods").replaceChildren(...buttons);
  const first = byId("card-methods").querySelector<HTMLInputElement>("input:not(:disabled)");
  if (first) first.checked = true;
  emailFor = quote.methods ? new Set(quote.methods.filter((method) => method.email !== false).map(({ id }) => id)) : null;
  showEmail();
}

const chosenMethod = (): string => byId("card-methods").querySelector<HTMLInputElement>("input:checked")?.value ?? "card";

function setStatus(text: string | null): void {
  const node = byId("card-status");
  node.hidden = !text;
  node.textContent = text ?? "";
}

type Step = "new" | "open" | "none";

/** What the person can do: start a card payment, or open again the page of one that is not finished. */
function showStep(step: Step, url = "#"): void {
  byId("card-form").hidden = step === "none";
  byId("card-start").hidden = step !== "new";
  showEmail();
  const link = byId<HTMLAnchorElement>("card-continue");
  link.hidden = step !== "open";
  link.href = url;
}

export function closeCard(): void {
  stopWatch?.();
  stopWatch = null;
}

function watch(context: CardContext, { id, url }: { id: string; url: string }): void {
  const { t, f } = context;
  closeCard();
  context.onBusy(true);
  showStep("open", url);
  setStatus(t("Waiting for the card provider to confirm. This page updates on its own."));
  stopWatch = poll(async () => {
    const current = await cardSessionState(context.api, id);
    if (current.status === "paid") {
      context.onPaid(current);
      return true;
    }
    if (current.status === "underpaid") {
      showStep("none");
      const link = helpLink(context.api, HOSTED_CARD_API, "card", id, context.spanish);
      const help = byId<HTMLAnchorElement>("card-help");
      help.hidden = !link;
      if (link) help.href = link;
      setStatus(link
        ? f("The card provider delivered less than the card total. Our support can check why. Your reference is {id}.", { id })
        : t("The card provider delivered less than the card total. Contact the seller with your order reference."));
      // The rest may still be on its way.
      return false;
    }
    if (current.status !== "expired") return false;
    remember(context.payload, { card: undefined });
    context.onBusy(false);
    setStatus(t("That card payment was not completed. You can start a new one."));
    showStep("new");
    return true;
  }, pause);
}

export async function openCard(context: CardContext): Promise<boolean> {
  const { t } = context;
  const pending = remembered(context.payload)?.card;
  if (pending) watch(context, pending);
  else showStep("new");
  let quote: CardQuote;
  try {
    quote = await cardQuote(context.api, cardAmount(context.payload), context.payload.w ?? "m");
  } catch (error) {
    byId("card-error").textContent = t(error instanceof Error ? error.message : String(error));
    return false;
  }
  renderQuote(context, quote);
  if (pending) byId("card-methods-field").hidden = true;
  else renderMethods(context, quote);
  return true;
}

export function bindCard(current: () => CardContext | null): void {
  byId("card-methods").addEventListener("change", showEmail);
  byId("card-start").addEventListener("click", async () => {
    const context = current();
    if (!context) return;
    const { t } = context;
    const error = byId("card-error");
    const button = byId<HTMLButtonElement>("card-start");
    const email = byId<HTMLInputElement>("card-email").value.trim();
    error.textContent = "";
    if (needsEmail() && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      error.textContent = t("Enter your email address. The card provider sends your receipt there.");
      return;
    }
    button.disabled = true;
    try {
      const session = await startCardSession(context.api, {
        payout: context.payload.r.POLYGON ?? "",
        amount: cardAmount(context.payload),
        payer: context.payload.w ?? "m",
        ...(needsEmail() ? { email } : {}),
        method: chosenMethod(),
      });
      const card = { id: session.id, url: session.checkoutUrl };
      remember(context.payload, { card, swap: undefined, started: undefined, outcome: undefined });
      // Inside a shop's page the card page opens in another tab, and this one learns how it went.
      if (framed()) watch(context, card);
      else window.location.assign(card.url);
    } catch (problem) {
      error.textContent = t(problem instanceof Error ? problem.message : String(problem));
    } finally {
      button.disabled = false;
    }
  });
}
