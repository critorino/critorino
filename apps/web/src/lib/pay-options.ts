import { cardQuote, serviceFeePercent } from "@critorino/core/card";
import type { CardFeePayer, NetworkId } from "@critorino/core/paylink";
import { ServiceError } from "@critorino/core/service-client";
import type { Currency } from "@critorino/core/summary";
import { explain, f, t } from "./page-language.ts";
import { aMoment } from "./poll.ts";

export interface PayOptions {
  setServices(services: { cardApi: string | null; conversions: boolean }): void;
  card(): CardFeePayer | null;
  conversions(): boolean;
  refresh(): void;
}

interface Options {
  amount: () => string;
  currency: () => Currency;
  hasPolygon: () => boolean;
  addPolygon: string;
  /** Whether customers with USDC or USDT on an Ethereum network could pay directly if the seller added an address. */
  lacksEthereum: () => boolean;
  addEthereum: string;
}

const ETHEREUM_LIKE: readonly NetworkId[] = ["ETHEREUM", "BASE", "ARBITRUM", "POLYGON", "BNB"];

export const lacksEthereum = (accepted: readonly NetworkId[]): boolean => accepted.length > 0 && !accepted.some((id) => ETHEREUM_LIKE.includes(id));

export function cardProblem(error: unknown): string {
  const refused = error instanceof ServiceError && error.status >= 400 && error.status < 500;
  return refused ? explain(error) : t("The card service is not answering, so the card total is unknown. Try again in a minute, or turn cards off for this link.");
}

function markup(): DocumentFragment {
  const template = document.createElement("template");
  template.innerHTML = `
    <div class="pay-option" data-option="card" hidden>
      <label class="check"><input type="checkbox" data-card /> <span>${t("Also accept cards")}</span></label>
      <label class="field" data-payer-field hidden><span class="label">${t("Service fee paid by")}</span>
        <select data-payer><option value="m" selected>${t("Me (recommended)")}</option><option value="c">${t("The customer")}</option></select></label>
      <p class="hint" data-card-hint aria-live="polite"></p>
    </div>
    <div class="pay-option" data-option="conversions" hidden>
      <label class="check"><input type="checkbox" data-conversions checked /> <span>${t("Accept other coins too, such as Bitcoin, Monero or Litecoin")}</span></label>
      <p class="hint">${t("The customer chooses from the list at checkout, up to $5,000. Their coin is converted and you receive USDT at your TRON or Ethereum address. It costs you nothing.")}</p>
      <p class="hint" data-direct-hint hidden></p>
    </div>`;
  return template.content;
}

export function mountPayOptions(host: HTMLElement, options: Options): PayOptions {
  host.replaceChildren(markup());
  const part = <T extends HTMLElement>(selector: string): T => host.querySelector<T>(selector)!;
  const cardBox = part<HTMLInputElement>("[data-card]");
  const payer = part<HTMLSelectElement>("[data-payer]");
  const hint = part("[data-card-hint]");
  part("[data-direct-hint]").textContent = options.addEthereum;
  let api: string | null = null;
  let quoted = "";

  function refresh(): void {
    part("[data-direct-hint]").hidden = !options.lacksEthereum();
    if (!api) return;
    part("[data-payer-field]").hidden = !cardBox.checked;
    const say = (text: string): void => {
      quoted = "";
      hint.textContent = text;
    };
    if (!cardBox.checked) return say(t("Customers pay by debit or credit card and you receive USDC on Polygon. No account or ID needed from you."));
    if (!options.hasPolygon()) return say(options.addPolygon);
    if (options.currency() !== "USD" && options.currency() !== "USDC") return say(t("Cards need an amount in USD or USDC."));
    const amount = options.amount();
    if (!amount) return say(t("Enter the amount to see the card total."));
    const key = `${amount}|${payer.value}`;
    if (key === quoted) return;
    quoted = key;
    const service = api;
    aMoment().then(() => (quoted === key ? cardQuote(service, amount, payer.value as CardFeePayer) : null)).then((quote) => {
      if (!quote || quoted !== key) return;
      const fee = f("Card total ${total}. You receive up to ${receive} in USDC after the {fee}% service fee. Some card providers take their own 3.5-7% out of that. The customer may be asked for ID.", { total: quote.charge, receive: quote.merchantReceives, fee: serviceFeePercent(quote) });
      hint.textContent = payer.value === "c" ? `${fee} ${t("A higher total at the last step makes some customers give up, so tell them about the fee before they reach the checkout.")}` : fee;
    }).catch((error: unknown) => {
      if (quoted === key) say(cardProblem(error));
    });
  }

  host.addEventListener("input", refresh);
  return {
    setServices(services) {
      api = services.cardApi;
      part('[data-option="card"]').hidden = !api;
      part('[data-option="conversions"]').hidden = !services.conversions;
      refresh();
    },
    card: () => (api && cardBox.checked ? (payer.value as CardFeePayer) : null),
    conversions: () => part<HTMLInputElement>("[data-conversions]").checked,
    refresh,
  };
}
