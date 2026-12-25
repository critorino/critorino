import { AllocationError, nextIndex } from "@critorino/core/allocation";
import { invoiceFromPayload, upsertInvoice } from "@critorino/core/invoices";
import { carries, sellableNetworks } from "@critorino/core/networks";
import {
  availableCoins,
  buildPaymentUrl,
  cardAmount,
  COIN_RAILS,
  coinLabel,
  createPayload,
  encodePayload,
  needsPriceWarning,
  type AddressMap,
  type CoinId,
  type NetworkId,
  type PaymentPayload,
} from "@critorino/core/paylink";
import { cardQuote } from "@critorino/core/card";
import type { LinkOrigin } from "@critorino/core/link-home";
import type { Currency } from "@critorino/core/summary";

import { byId, complain, glideTo, typedAmount } from "../../lib/dom.ts";
import { cardProblem, lacksEthereum, mountPayOptions, type PayOptions } from "../../lib/pay-options.ts";
import { mountDetails, type DetailsForm } from "../../lib/order-details.ts";
import { renderPreview, showResult } from "../../lib/preview.ts";
import { markProgress } from "../../lib/summary.ts";
import { bindShare, renderShare, shareResult, type ShareResult } from "../../lib/share.ts";
import { apiUrl, fetchJson, linkHomeFor } from "../../lib/site.ts";
import { changed, ctx, ensurePrices, fundedIndices, openIndices, save, watchOnPhone } from "../context.ts";
import { confirmAction } from "../dialogs.ts";
import { addressesFor, watches } from "../scan.ts";

const ADD_POLYGON = "Cards pay out in USDC on Polygon. Watch an EVM key under Keys first.";
let result: ShareResult | null = null;
let details: DetailsForm | null = null;
let options: PayOptions | null = null;

const polygonAddress = (index: number): string | null => {
  const keys = ctx().vault.data.keys;
  const polygon = payableNetworks().find((network) => network.id === "POLYGON");
  return (keys && polygon && addressesFor(keys, polygon, index, 1)[0]?.address) || null;
};

function payableNetworks() {
  const keys = ctx().vault.data.keys;
  return sellableNetworks(ctx().networks).filter((network) => keys && watches(keys, network));
}

function railsFor(coin: CoinId): NetworkId[] {
  const available = new Set(payableNetworks().filter((network) => carries(network, coin)).map((network) => network.id));
  return COIN_RAILS[coin].filter((rail) => available.has(rail));
}

function fillCoins(): void {
  const select = byId<HTMLSelectElement>("link-coin");
  const chosen = select.value;
  const coins = (Object.keys(COIN_RAILS) as CoinId[]).filter((coin) => railsFor(coin).length);
  select.replaceChildren(new Option("Customer chooses", ""), ...coins.map((coin) => new Option(coinLabel(coin), coin)));
  select.value = coins.includes(chosen as CoinId) ? chosen : "";
  fillNetworks();
}

function fillNetworks(): void {
  const coin = byId<HTMLSelectElement>("link-coin").value as CoinId | "";
  const select = byId<HTMLSelectElement>("link-network");
  const chosen = select.value;
  const rails: string[] = coin ? railsFor(coin) : [];
  select.replaceChildren(new Option(coin ? "Customer chooses" : "Any network", ""), ...rails.map((rail) => new Option(ctx().networks.find((network) => network.id === rail)?.label ?? rail, rail)));
  select.disabled = rails.length < 2;
  select.value = rails.length === 1 ? rails[0]! : rails.includes(chosen) ? chosen : "";
}

const home = (): LinkOrigin => linkHomeFor(ctx().vault.data.settings, ctx());

function chooseIndex(): number {
  const manual = byId<HTMLInputElement>("link-index").value.trim();
  if (manual) {
    const index = Number(manual);
    if (!Number.isSafeInteger(index) || index < 0) throw new AllocationError("The address number must be a whole number.");
    if (openIndices().has(index)) throw new AllocationError(`Address ${index} already has an open request. Two open requests on one address cannot be told apart.`);
    return index;
  }
  const { keys, settings, invoices } = ctx().vault.data;
  return nextIndex({
    strategy: settings.allocation,
    firstIndex: keys?.firstIndex ?? 1,
    poolSize: settings.poolSize,
    usedIndices: invoices.map((invoice) => invoice.index),
    openIndices: openIndices(),
    fundedIndices: fundedIndices(),
  });
}

function addressesAt(index: number, coin: CoinId | null, network: NetworkId | null): AddressMap {
  const keys = ctx().vault.data.keys;
  if (!keys) return {};
  const wanted = new Set<string>(coin ? (network ? [network] : railsFor(coin)) : payableNetworks().map((entry) => entry.id));
  const map: AddressMap = {};
  for (const entry of payableNetworks()) {
    if (!wanted.has(entry.id)) continue;
    const address = addressesFor(keys, entry, index, 1)[0]?.address;
    if (address) map[entry.id as NetworkId] = address;
    else if (entry.kind === "SOLANA" && wanted.size === 1) {
      throw new Error(`All ${keys.solAddresses?.length ?? 0} listed Solana addresses are taken. List more under Keys, Watch Solana addresses.`);
    }
  }
  return map;
}

/** Prices of today, to judge later whether a coin that moves was enough. Without them the price of that day is used. */
async function pricesFor(payload: PaymentPayload): Promise<Record<string, number> | null> {
  if (payload.q !== undefined) return null;
  await ensurePrices();
  const rates = ctx().prices?.rates ?? {};
  const coins = availableCoins(payload).map(({ coin }) => coin).filter((coin) => rates[coin] !== undefined);
  return coins.length ? Object.fromEntries(coins.map((coin) => [coin, rates[coin]!])) : null;
}

/** Whether nothing was ever seen at these addresses, as far as this console knows. */
function neverUsed(index: number): boolean {
  const used = fundedIndices();
  return used !== null && !used.has(index) && !ctx().vault.data.invoices.some((invoice) => invoice.index === index);
}

function currency(): Currency {
  return byId<HTMLSelectElement>("link-currency").value as Currency;
}

async function shortLink(payload: PaymentPayload, host: LinkOrigin): Promise<string | null> {
  if (!host.shortLinks) return null;
  try {
    const body = await fetchJson<{ order?: string }>(apiUrl("/api/orders"), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ encoded: encodePayload(payload) }),
    });
    return body.order ? `${host.origin}/pay/${body.order}` : null;
  } catch {
    return null;
  }
}

function expiry(): number | null {
  const choice = byId<HTMLSelectElement>("link-expiry").value;
  if (!choice) return null;
  if (choice !== "custom") return Date.now() + Number(choice) * 1000;
  const at = new Date(byId<HTMLInputElement>("link-date").value).getTime();
  if (!Number.isFinite(at) || at <= Date.now()) throw new Error("Pick a date and time in the future.");
  return at;
}

/** The coin somebody must use: the one chosen, or the one the price is in. */
function pinnedCoin(): CoinId | null {
  const priced = currency();
  return (priced === "USD" ? byId<HTMLSelectElement>("link-coin").value || null : priced) as CoinId | null;
}

function drawPreview(): void {
  const amount = typedAmount("link-amount");
  const name = byId<HTMLInputElement>("link-label").value.trim();
  const coin = pinnedCoin();
  const network = byId<HTMLSelectElement>("link-network").value as NetworkId | "";
  const priced = currency();
  const offered = (Object.keys(COIN_RAILS) as CoinId[])
    .filter((entry) => !coin || entry === coin)
    .map((entry) => ({ coin: entry, rails: railsFor(entry).filter((rail) => !network || rail === network) }))
    .filter(({ rails }) => rails.length);
  byId("link-bar-amount").textContent = renderPreview({
    name,
    amount,
    currency: priced,
    details: details?.read(),
    offered,
    labelOf: (id) => ctx().networks.find((entry) => entry.id === id)?.label ?? id,
    noCoins: "None of your watched keys covers that coin and network.",
    payload: () => createPayload({ ...(details?.read() ?? {}), amountUsd: priced === "USD" ? amount : null, amountCoin: priced === "USD" ? null : amount, label: name || "-", addresses: addressesAt(ctx().vault.data.keys?.firstIndex ?? 1, coin, network || null), index: 0, chainEnv: ctx().env, expiresAt: null, coin, network: network || null }),
  });
  byId("link-currency-hint").textContent = priced === "USD"
    ? "They pay these dollars in the coin they pick, at the price when they open the link."
    : `They pay exactly this many ${priced}.`;
  markProgress(byId("link-form"), { amount: Number(amount) > 0 && Boolean(name), coins: offered.length > 0 });
}

async function create(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const error = byId("link-error");
  error.textContent = "";
  try {
    const chosen = (byId<HTMLSelectElement>("link-coin").value || null) as CoinId | null;
    const priced = currency();
    if (priced !== "USD" && chosen && chosen !== priced) throw new Error(`The amount is in ${priced}, so the customer must pay in ${priced}. Set Coin to ${priced} or Customer chooses.`);
    const coin = priced === "USD" ? chosen : priced;
    const network = (byId<HTMLSelectElement>("link-network").value || null) as NetworkId | null;
    const expiresAt = expiry();
    if (priced === "USD" && needsPriceWarning({ coin, expiresAt })) {
      const go = await confirmAction(
        `A fixed ${coin} price with no deadline`,
        `The customer is quoted at the moment they open the link. If ${coin} falls before they pay, you receive less in dollars than you asked for. A deadline limits that risk.`,
        "Create it anyway",
      );
      if (!go) return;
    }
    const index = chooseIndex();
    const optional = (id: string): string | null => byId<HTMLInputElement>(id).value.trim() || null;
    const amount = typedAmount("link-amount");
    const card = options?.card() ?? null;
    const addresses = addressesAt(index, coin, network);
    if (card) {
      const polygon = polygonAddress(index);
      if (!polygon) throw new Error(ADD_POLYGON);
      addresses.POLYGON = polygon;
    }
    const payload = createPayload({
      ...(details?.read() ?? {}),
      amountUsd: priced === "USD" ? amount : null,
      amountCoin: priced === "USD" ? null : amount,
      label: byId<HTMLInputElement>("link-label").value.trim(),
      addresses,
      index,
      chainEnv: ctx().env,
      expiresAt,
      coin,
      network,
      returnUrl: optional("link-return"),
      language: byId<HTMLSelectElement>("link-language").value || null,
      localAmount: optional("link-local"),
      card,
      conversions: options?.conversions() ?? true,
      ...(optional("link-order") ? { orderNumber: optional("link-order") ?? "" } : {}),
    });
    if (!Object.keys(payload.r).length) throw new Error("None of your watched keys covers that coin and network.");
    const host = home();
    const cardApi = ctx().cardApi;
    const cardReceives = card && cardApi ? (await cardQuote(cardApi, cardAmount(payload), card).catch((problem: unknown) => { throw new Error(cardProblem(problem)); })).merchantReceives : null;
    const url = (await shortLink(payload, host)) ?? buildPaymentUrl(host.origin, payload);
    const invoice = invoiceFromPayload(payload, { url, rates: await pricesFor(payload), fresh: neverUsed(index), cardReceives });
    const data = ctx().vault.data;
    data.invoices = upsertInvoice(data.invoices, invoice);
    save();
    watchOnPhone();
    result = shareResult(payload, url);
    byId<HTMLInputElement>("link-order").value = "";
    byId<HTMLInputElement>("link-index").value = "";
    details?.reset();
    renderResult();
    glideTo(byId("link-result"));
    changed();
  } catch (problem) {
    complain(error, problem instanceof Error ? problem.message : String(problem));
  }
}

function renderResult(): void {
  showResult(Boolean(result));
  if (!result) return;
  const { payload } = result;
  renderShare(result);
  const number = document.createElement("span");
  number.id = "result-index";
  number.textContent = String(payload.i);
  byId("result-note").replaceChildren("Paid to your address number ", number, payload.e
    ? `. Expires ${new Date(payload.e).toLocaleString()}. It appears under Activity until it is paid or expires.`
    : ". No deadline. It appears under Activity until it is paid.");
}

export function bindPayments(): void {
  details = mountDetails(byId("link-details"), { currency, amountInput: byId<HTMLInputElement>("link-amount"), onChange: drawPreview });
  byId<HTMLSelectElement>("link-currency").addEventListener("change", () => details?.refresh());
  byId<HTMLSelectElement>("link-expiry").addEventListener("change", (event) => { byId("link-date-field").hidden = (event.target as HTMLSelectElement).value !== "custom"; });
  byId("result-new").addEventListener("click", () => {
    result = null;
    renderResult();
  });
  byId<HTMLSelectElement>("link-coin").addEventListener("change", fillNetworks);
  byId<HTMLFormElement>("link-form").addEventListener("submit", (event) => void create(event));
  options = mountPayOptions(byId("link-options"), {
    amount: () => typedAmount("link-amount"),
    currency,
    hasPolygon: () => polygonAddress(0) !== null,
    addPolygon: ADD_POLYGON,
    lacksEthereum: () => { const keys = ctx().vault.data.keys; return Boolean(keys) && lacksEthereum(payableNetworks().filter((network) => addressesFor(keys!, network, 0, 1).length).map(({ id }) => id as NetworkId)); },
    addEthereum: "Watch an EVM key under Keys too. Customers with USDC or USDT on Ethereum, Base, Arbitrum, Polygon or BNB then pay you directly, with no conversion cost.",
  });
  for (const event of ["input", "change"]) byId("link-form").addEventListener(event, () => { options?.refresh(); drawPreview(); });
  bindShare(() => result);
}

export function renderPayments(): void {
  const { env, cardApi, swapApi } = ctx();
  options?.setServices({ cardApi: env === "mainnet" ? cardApi : null, conversions: env === "mainnet" && Boolean(swapApi) });
  fillCoins();
  renderResult();
  drawPreview();
}
