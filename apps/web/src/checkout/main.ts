import { checkAddresses } from "@critorino/chains/addresses";
import { linkReference } from "@critorino/chains/solana";
import { toAtomic } from "@critorino/core/amounts";
import { isBlocked } from "@critorino/core/blocked";
import { carries, decimalsFor, explorerLink, type Network } from "@critorino/core/networks";
import {
  availableCoins,
  COIN_NAMES,
  decodePayload,
  dueInCoin,
  isExpired,
  paymentUri,
  remainingMs,
  type CoinId,
  type NetworkId,
  type PaymentPayload,
} from "@critorino/core/paylink";
import { decodeLink } from "@critorino/core/readable-link";
import { showBrand } from "./brand.ts";
import { qrToSvg, receiptHtml, receiptPdf, safeFileName, type QrMatrix, type ReceiptData } from "@critorino/core/receipt";
import { orderSummary, type OrderSummary } from "@critorino/core/summary";

import { coinIcon, icon, mountIcons, networkIcon } from "../lib/icons.ts";
import { bindCopy } from "../lib/copy.ts";
import { bindMenus, byId, closeMenus, download, framed, glideTo, toast } from "../lib/dom.ts";
import { applyStaticText, language, type Language } from "../lib/i18n.ts";
import { qrMatrix, qrPng } from "../lib/qr.ts";
import { apiUrl, BASE, EnvironmentMismatch, fetchJson, loadNetworks, loadPrices, type Prices, type SiteConfig } from "../lib/site.ts";
import { connectEvm, connectTron, payBitcoin, payEvm, payTron, railWallets, watchEvmWallets, WalletError, type DetectedWallet, type PaymentOrder } from "./wallets.ts";
import { isEnough, isExcess } from "@critorino/core/invoices";
import { watchDeposit, type WatchReading } from "./watch.ts";
import { bindCard, cardApiFor, closeCard, openCard, type CardContext } from "./card.ts";
import { choiceButton } from "./choice.ts";
import type { CardSessionState } from "@critorino/core/card";
import type { SwapState, SwapTarget } from "@critorino/core/swap";
import { remember, remembered, type Memory, type Outcome, type Quote } from "./memory.ts";
import { bindSwap, closeSwap, openSwap, swapOffer, swapOutputs } from "./swap.ts";

const QUOTE_TTL_MS = 15 * 60 * 1000;
/** A payment sent just before the amount changed still counts when it lands a little later. */
const EARLIER_AMOUNT_MS = 10 * 60 * 1000;
const RETRY_PRICE_MS = 30_000;
const PROOF_AGAIN_MS = 60_000;
const RETURN_SECONDS = 10;
const STABLECOINS = new Set<CoinId>(["USDC", "USDT"]);

interface State {
  lang: Language;
  payload: PaymentPayload | null;
  site: SiteConfig | null;
  coin: CoinId | null;
  network: Network | null;
  quote: Quote | null;
  /** The amount asked for before the last change of price. */
  earlier: { atomic: bigint; until: number } | null;
  renewal: number | undefined;
  proofAgain: number | undefined;
  /** A part of the amount arrived, so the rest is asked for at the same price. */
  partial: boolean;
  /** Given by the customer's own wallet. */
  txid: string | null;
  matrix: QrMatrix | null;
  evmWallets: DetectedWallet[];
  connected: { wallet: DetectedWallet; account: string } | null;
  stopWatch: (() => void) | null;
  /** Goes up with every choice, so that an answer for an earlier one is recognised. */
  choice: number;
  /** "elsewhere": a card payment or a conversion is on its way, and the link's deadline does not end it. */
  phase: "choosing" | "paying" | "elsewhere" | "grace" | "sent" | "paid" | "closed";
  paymentUrl: string;
  summary: OrderSummary | null;
  card: CardContext | null;
}

const state: State = {
  lang: language(),
  payload: null,
  site: null,
  coin: null,
  network: null,
  quote: null,
  earlier: null,
  renewal: undefined,
  proofAgain: undefined,
  partial: false,
  txid: null,
  matrix: null,
  evmWallets: [],
  connected: null,
  stopWatch: null,
  phase: "choosing",
  choice: 0,
  paymentUrl: window.location.href,
  summary: null,
  card: null,
};

const t = (text: string): string => state.lang.t(text);
const f = (text: string, values: Record<string, string | number>): string => state.lang.f(text, values);

function payload(): PaymentPayload {
  if (!state.payload) throw new Error("No payment request is loaded.");
  return state.payload;
}

function formatUsd(value: number, digits?: number): string {
  return new Intl.NumberFormat(state.lang.region, {
    style: "currency",
    currency: "USD",
    ...(digits === undefined ? {} : { maximumFractionDigits: digits }),
  }).format(value);
}

function show(id: string, visible: boolean): void {
  byId(id).hidden = !visible;
}

function fail(message: string): void {
  state.phase = "closed";
  stopWatching();
  byId("error-body").textContent = message;
  show("stage-loading", false);
  show("stage-order", false);
  show("stage-error", true);
}

/** The public site keeps a list of addresses reported for fraud. When it cannot be read, the link opens as usual. */
async function reported(addresses: string[]): Promise<boolean> {
  const list = document.querySelector<HTMLMetaElement>('meta[name="critorino-blocked"]')?.content;
  if (!list) return false;
  return isBlocked(addresses, await fetchJson<unknown>(list, {}, 4_000).catch(() => []));
}

async function resolvePayload(): Promise<PaymentPayload> {
  const fragment = window.location.hash.replace(/^#/, "");
  if (fragment) {
    const payload = decodeLink(fragment);
    if (payload.r.SOLANA && !payload.f) payload.f = await linkReference(fragment);
    return payload;
  }
  const short = window.location.pathname.match(/\/pay\/([^/]+)$/);
  if (!short?.[1]) throw new Error(t("This payment link is empty."));
  const body = await fetchJson<{ encoded?: string }>(apiUrl(`/api/orders/${encodeURIComponent(short[1])}`));
  if (!body.encoded) throw new Error(t("This payment link could not be opened."));
  return decodePayload(body.encoded);
}

async function shortUrlFor(order: string): Promise<string> {
  if (!window.location.hash) return window.location.href;
  try {
    await fetchJson(apiUrl(`/api/orders/${encodeURIComponent(order)}`), {}, 5_000);
    return `${window.location.origin}${BASE}/pay/${encodeURIComponent(order)}`;
  } catch {
    return window.location.href;
  }
}

function showLanguage(): void {
  applyStaticText(document, t);
  const folder = state.lang.locale === "es" ? "/es" : "";
  document.querySelectorAll<HTMLAnchorElement>(".legal-links a").forEach((link) => { link.pathname = folder + link.pathname.replace(/^\/es\//, "/"); });
}

async function boot(): Promise<void> {
  mountIcons();
  showLanguage();
  bindStatic();
  let decoded: PaymentPayload;
  try {
    decoded = await resolvePayload();
  } catch (error) {
    // What is wrong with a link is for its seller. A customer who reads another language gets the gist in theirs.
    const reason = error instanceof Error ? error.message : String(error);
    fail(t(reason) === reason && state.lang.locale !== "en" ? `${t("This payment link is damaged. Ask the seller for a new one.")} (${reason})` : t(reason));
    return;
  }
  state.lang = language(decoded.g ?? null);
  showLanguage();
  const { addresses, problems } = checkAddresses(decoded.r, decoded.c);
  if (problems.length) {
    fail(problems.map((problem) => t(problem.message)).join(" "));
    return;
  }
  decoded.r = addresses;
  if (await reported(Object.values(addresses))) {
    show("error-advice", false);
    fail(t("This payment link was reported to us and we switched it off. Do not pay it. If you already did, open a ticket on our support page with your transaction ID."));
    return;
  }

  try {
    state.site = await loadNetworks(decoded.c);
  } catch (error) {
    fail(error instanceof EnvironmentMismatch
      ? t("This payment link was made for a different network than this page serves, so it cannot be paid here.")
      : t("The payment page could not load its settings. Try again in a moment."));
    return;
  }
  state.payload = decoded;
  void showBrand(decoded);
  void shortUrlFor(decoded.o).then((url) => { state.paymentUrl = url; });
  renderOrder();
}

function renderSummary(summary: OrderSummary): void {
  const image = byId<HTMLImageElement>("order-image");
  if (summary.image) {
    image.alt = summary.title ?? payload().l;
    image.addEventListener("error", () => { image.hidden = true; }, { once: true });
    image.addEventListener("load", () => { image.hidden = false; }, { once: true });
    image.src = summary.image;
  }
  const title = byId("order-title");
  title.hidden = !summary.title;
  title.textContent = summary.title ?? "";
  const note = byId("order-note");
  note.hidden = !summary.note;
  note.textContent = summary.note ?? "";

  const rows = [
    ...summary.lines.map((line) => [line.quantity > 1 ? `${line.name} \u00d7 ${line.quantity}` : line.name, line.total]),
    ...summary.adjustments.map((entry) => [t(entry.label), entry.amount]),
  ];
  show("order-summary", summary.lines.length > 0);
  if (!summary.lines.length) return;
  const count = summary.lines.reduce((sum, line) => sum + line.quantity, 0);
  byId("summary-count").textContent = count === 1 ? t("1 item") : f("{count} items", { count });
  byId("summary-lines").replaceChildren(...rows.map(([name, amount]) => {
    const row = document.createElement("tr");
    const head = document.createElement("th");
    head.scope = "row";
    head.textContent = name ?? "";
    const cell = document.createElement("td");
    cell.className = "num figure";
    cell.textContent = amount ?? "";
    row.append(head, cell);
    return row;
  }));
  byId("summary-total").textContent = summary.total;
  byId<HTMLDetailsElement>("order-summary").open = summary.lines.length <= 4;
}

function renderOrder(): void {
  const order = payload();
  document.title = `${order.l} | ${t("Checkout")}`;
  state.summary = orderSummary(order, state.lang.region);
  byId("order-label").textContent = order.l;
  byId("order-amount").textContent = state.summary.total;
  byId("order-number").textContent = order.o;
  renderSummary(state.summary);
  const local = byId("order-local");
  local.hidden = !order.m;
  local.textContent = order.m ?? "";
  show("test-tag", order.c === "testnet");
  show("stage-loading", false);
  show("stage-order", true);

  const before = remembered(order);
  if (before?.outcome?.settled) {
    showOutcome(before.outcome);
    return;
  }
  if (isExpired(order) && !before) {
    expire();
    return;
  }
  const clock = (): void => {
    if (order.e === null) return;
    show("deadline", state.phase !== "elsewhere");
    tickDeadline();
    window.setInterval(tickDeadline, 1000);
  };
  // On a link that has expired, what was already under way is found first.
  const late = isExpired(order);
  if (!late) clock();
  void renderCoins(before).then(() => { if (late) clock(); });
}

const GRACE_MS = 15 * 60 * 1000;

function expire(): void {
  if (state.phase === "sent" || state.phase === "paid" || state.phase === "grace" || state.phase === "elsewhere") {
    show("deadline", false);
    return;
  }
  if (state.phase === "paying" && (state.stopWatch || state.network?.kind === "MONERO")) {
    enterGrace();
    return;
  }
  fail(t("This payment link has expired. Ask the seller for a new one."));
}

function enterGrace(): void {
  state.phase = "grace";
  show("deadline", false);
  byId("step-pay").classList.add("is-grace");
  if (state.network?.kind === "MONERO") {
    byId("watch-status").textContent = t("This link has expired, so it takes no new payments. If you already sent yours, the seller's wallet has it.");
    return;
  }
  byId("watch-status").textContent = t("This link has expired, so it takes no new payments. If you already sent yours, keep this page open: it keeps watching for 15 more minutes.");
  window.setTimeout(() => {
    if (state.phase === "grace") fail(t("This payment link has expired and no payment arrived. If you sent one, give the seller your transaction ID."));
  }, GRACE_MS);
}

function tickDeadline(): void {
  if (state.phase === "closed" || state.phase === "grace") return;
  const left = remainingMs(payload());
  if (left === null) return;
  if (left <= 0) {
    expire();
    return;
  }
  const seconds = Math.floor(left / 1000);
  const hours = Math.floor(seconds / 3600);
  const clock = [hours, Math.floor((seconds % 3600) / 60), seconds % 60]
    .filter((part, index) => index > 0 || part > 0)
    .map((part) => String(part).padStart(2, "0"))
    .join(":");
  byId("deadline-clock").textContent = clock;
  byId("deadline").classList.toggle("is-urgent", left < 5 * 60 * 1000);
}

function networkById(id: NetworkId): Network | null {
  return state.site?.networks.find((network) => network.id === id) ?? null;
}

/** Conversions have a flat cost of a few dollars, which weighs most here. */
const SMALL_DOLLARS = 50;

function isSmall(asked: PaymentPayload): boolean {
  const dollars = asked.a ?? (asked.k && STABLECOINS.has(asked.k) && asked.q ? Number(asked.q) : null);
  return dollars !== null && dollars < SMALL_DOLLARS;
}

async function renderCoins(before: Memory | null): Promise<void> {
  const coins = availableCoins(payload()).filter((entry) => entry.rails.some((rail) => payable(rail, entry.coin)));
  const cardApi = cardApiFor(payload(), state.site);
  const offer = await Promise.race([swapOffer(state.site?.swapApi ?? null, payload()), new Promise<null>((resolve) => window.setTimeout(() => resolve(null), 3_000))]);
  const swap = offer && state.site && swapOutputs(payload(), offer, state.site.networks).length ? offer : null;
  if (!coins.length && !cardApi && !before) {
    fail(t("This payment link does not accept any coin this page can take."));
    return;
  }
  const small = isSmall(payload());
  byId("swap-small").hidden = !small || !coins.length;
  const grid = byId("coin-grid");
  grid.replaceChildren(
    ...coins.map(({ coin }) => choiceButton("coin", coin, coin, t(STABLECOINS.has(coin) ? `${COIN_NAMES[coin]}, stablecoin` : COIN_NAMES[coin]), coinIcon(coin))),
    ...(cardApi ? [choiceButton("coin", "CARD", t("Card"), t("Card, or Apple Pay, Google Pay or PayPal where available"), coinIcon("CARD"))] : []),
    ...(swap ? [choiceButton("coin", "SWAP", t("Another coin"), t(small ? "Costs more on small payments" : "Bitcoin, Monero and more, converted for the seller"), icon("refresh", "coin-icon"))] : []),
  );
  grid.querySelectorAll<HTMLInputElement>("input").forEach((input) => {
    input.addEventListener("change", () => {
      if (input.value === "CARD" && cardApi) selectCard(cardApi);
      else if (input.value === "SWAP" && swap) selectSwap(swap);
      else {
        selectCoin(input.value as CoinId);
        if (!byId("step-network").hidden) glideTo(byId("step-network"));
      }
    });
  });
  const mark = (value: string): void => {
    const choice = grid.querySelector<HTMLInputElement>(`input[value="${value}"]`);
    if (choice) choice.checked = true;
  };
  if (before?.swap && state.site?.swapApi) {
    mark("SWAP");
    selectSwap(swap);
    return;
  }
  if (before?.card && cardApi) {
    mark("CARD");
    selectCard(cardApi);
    return;
  }
  if (before?.started && resume(before)) {
    mark(before.started.coin);
    return;
  }
  if (isExpired(payload())) return;
  if (coins.length === 1 && coins[0] && !cardApi && !swap) {
    show("step-coin", false);
    selectCoin(coins[0].coin);
  }
}

function selectCard(api: string): void {
  resetPayment();
  state.coin = null;
  show("step-network", false);
  show("step-card", true);
  state.card = { api, payload: payload(), spanish: state.lang.locale === "es", t, f, onPaid: showCardDone, onBusy };
  void openCard(state.card);
}

/** A payment on its way through a card or a conversion is past the link's deadline, which was to begin it. */
function onBusy(busy: boolean): void {
  state.phase = busy ? "elsewhere" : "choosing";
  show("deadline", !busy && payload().e !== null);
}

function selectSwap(offer: Awaited<ReturnType<typeof swapOffer>>): void {
  resetPayment();
  state.coin = null;
  show("step-network", false);
  show("step-swap", true);
  const site = state.site;
  if (!site?.swapApi) return;
  void openSwap({ api: site.swapApi, payload: payload(), networks: site.networks, spanish: state.lang.locale === "es", t, f, due: swapDue, onDone: showSwapDone, onBusy }, offer);
}

/** The amount does not depend on a price read now: the seller, or the service that watches for it, already set it. */
const isFixed = (): boolean => payload().q !== undefined || payload().z !== undefined;

async function swapDue(coin: CoinId): Promise<string> {
  if (isFixed()) return dueInCoin(payload(), coin, null);
  const prices = await loadPrices();
  const rate = prices.rates[coin];
  if (rate === undefined) throw new Error("Live prices are unavailable right now. Try again in a moment.");
  return dueInCoin(payload(), coin, rate);
}

/** What happened to the payment. The rings of the logo stay apart until the money is confirmed, and then link. */
function showOutcome(outcome: Outcome): void {
  const { settled, title, body, extra, label, reference, href } = outcome;
  if (settled) stopWatching();
  state.phase = settled ? "paid" : "sent";
  remember(payload(), { outcome });
  for (const step of ["step-coin", "step-network", "step-pay", "step-card", "step-swap"]) show(step, false);
  byId("step-pay").classList.remove("is-grace");
  byId("done-notice").classList.toggle("notice-success", settled);
  byId("done-title").textContent = title;
  byId("done-body").textContent = body;
  byId("done-extra").textContent = extra;
  show("done-extra", Boolean(extra));
  byId("done-ref-label").textContent = label;
  const link = byId<HTMLAnchorElement>("done-link");
  link.textContent = reference;
  if (href) link.href = href;
  else link.removeAttribute("href");
  show("stage-done", true);
  const mark = byId("done-mark");
  // Two frames, so that the rings are seen apart before they link.
  if (settled) requestAnimationFrame(() => requestAnimationFrame(() => delete mark.dataset["link"]));
  else mark.dataset["link"] = "apart";
  if (!settled) return;
  show("deadline", false);
  offerReturn();
}

/** A payment that someone else carried to the seller. */
function showArrived(body: string, network: Network | null, txid: string | null, label: string, id: string): void {
  showOutcome({
    settled: true, title: t("Payment received"), body, extra: "",
    label: txid ? t("Transaction") : label,
    reference: txid ?? id,
    href: txid && network ? explorerLink(network, "tx", txid) : null,
  });
}

function showSwapDone(result: SwapState, target: SwapTarget): void {
  const network = networkById(target.network);
  const txid = result.payoutTxid && network?.kind === "EVM" && /^[0-9a-f]{64}$/i.test(result.payoutTxid) ? `0x${result.payoutTxid}` : result.payoutTxid;
  showArrived(f("Your coins were converted and the seller received {coin} on {network}.", { coin: target.coin, network: network?.label ?? target.network }), network, txid, t("Conversion"), result.id);
}

function showCardDone(result: CardSessionState): void {
  showArrived(t("Your card payment reached the seller as USDC on Polygon. The card provider emails your receipt."), networkById("POLYGON"), result.txid, t("Card payment"), result.id);
}

function selectCoin(coin: CoinId): void {
  state.coin = coin;
  resetPayment();
  const rails = (availableCoins(payload()).find((entry) => entry.coin === coin)?.rails ?? []).filter((rail) => payable(rail, coin));
  if (rails.length === 1 && rails[0]) {
    show("step-network", false);
    void selectNetwork(rails[0]);
    return;
  }
  const grid = byId("network-grid");
  grid.replaceChildren(...rails.map((rail) => {
    const network = networkById(rail);
    return choiceButton("network", rail, network?.label ?? rail, "", networkIcon(rail));
  }));
  grid.querySelectorAll<HTMLInputElement>("input").forEach((input) => {
    input.addEventListener("change", () => void selectNetwork(input.value as NetworkId));
  });
  show("step-network", true);
}

function stopWatching(): void {
  window.clearTimeout(state.proofAgain);
  state.stopWatch?.();
  state.stopWatch = null;
  window.clearTimeout(state.renewal);
}

function resetPayment(): void {
  state.choice += 1;
  stopWatching();
  state.network = null;
  state.quote = null;
  state.earlier = null;
  state.partial = false;
  state.txid = null;
  state.connected = null;
  state.phase = "choosing";
  state.card = null;
  closeSwap();
  closeCard();
  for (const id of ["proof-id", "proof-key"]) byId<HTMLInputElement>(id).value = "";
  byId("proof-error").textContent = "";
  show("step-pay", false);
  show("step-card", false);
  show("step-swap", false);
}

function payable(rail: NetworkId, coin: CoinId): boolean {
  const network = networkById(rail);
  return Boolean(network && carries(network, coin));
}

function tokenFor(network: Network, coin: CoinId): string | null {
  return network.nativeAssets.includes(coin) ? null : network.tokens[coin] ?? null;
}

function decimalsOf(network: Network, coin: CoinId): number {
  return decimalsFor(network, coin);
}

async function selectNetwork(id: NetworkId): Promise<void> {
  const network = networkById(id);
  const coin = state.coin;
  if (!network || !coin) return;
  resetPayment();
  state.coin = coin;
  if (!payload().r[id]) {
    toast(t("This link has no address for that network."));
    return;
  }
  if (!network.nativeAssets.includes(coin) && !tokenFor(network, coin)) {
    toast(f("{coin} is not available on {network}. Pick another network.", { coin, network: network.label }));
    return;
  }
  state.network = network;
  try {
    if (!(await refreshQuote())) return;
  } catch (error) {
    toast(error instanceof Error ? t(error.message) : t("Live prices are unavailable right now. Try again in a moment."));
    return;
  }
  // Of several ways that were tried, the last one is the one to come back to.
  remember(payload(), { card: undefined, swap: undefined, outcome: undefined, proof: undefined });
  showPayment();
  glideTo(byId("step-pay"));
  startWatch(null);
}

function showPayment(): void {
  state.phase = "paying";
  renderPayment();
  show("step-pay", true);
  renewLater();
}

/** Goes on where this browser left a payment: same coin, same amount, and counting from what the address held then. */
function resume({ started, outcome, proof }: Memory): boolean {
  const network = started && networkById(started.network);
  if (!network || !payload().r[started.network] || !payable(started.network, started.coin)) return false;
  Object.assign(state, { coin: started.coin, network, quote: started.quote, txid: started.txid });
  if (outcome) showOutcome(outcome);
  else showPayment();
  startWatch(started.baseline === null ? null : BigInt(started.baseline));
  if (outcome && proof) proveAgain(proof, 0);
  return true;
}

function keepStarted(baseline: bigint | null): void {
  const { coin, network, quote, txid } = state;
  if (coin && network && quote) remember(payload(), { started: { coin, network: network.id as NetworkId, quote, baseline: baseline?.toString() ?? null, txid } });
}

/** The amount of a coin that moves holds for 15 minutes. Whoever is still here then sees it change. */
function renewLater(pause = (state.quote?.at ?? 0) + QUOTE_TTL_MS - Date.now()): void {
  window.clearTimeout(state.renewal);
  if (state.coin && state.quote && state.quote.rate !== null && !STABLECOINS.has(state.coin)) state.renewal = window.setTimeout(() => void renew(), Math.max(0, pause));
}

async function renew(): Promise<void> {
  const { coin, network, quote } = state;
  if (state.phase !== "paying" || state.partial || !coin || !network || !quote) return;
  try {
    if (!(await refreshQuote())) return;
  } catch {
    renewLater(RETRY_PRICE_MS);
    return;
  }
  if (state.quote?.amount !== quote.amount) {
    state.earlier = { atomic: toAtomic(quote.amount, decimalsOf(network, coin)), until: Date.now() + EARLIER_AMOUNT_MS };
    renderPayment();
    toast(t("The price moved, so the amount was updated."));
  }
  renewLater();
}

/** What an arrival is compared with. */
function expectedFor(arrived: bigint, decimals: number): bigint {
  const asked = toAtomic(state.quote?.amount ?? "0", decimals);
  const { earlier } = state;
  return earlier && Date.now() < earlier.until && !isEnough(arrived, asked) && isEnough(arrived, earlier.atomic) ? earlier.atomic : asked;
}

/** False when another coin or network was chosen while the price was on its way. Its amount must not replace the new one. */
async function refreshQuote(): Promise<boolean> {
  const { coin, choice } = state;
  if (!coin) return false;
  if (isFixed()) {
    state.quote = { amount: dueInCoin(payload(), coin, null), rate: null, live: true, at: Date.now() };
    return true;
  }
  let prices: Prices;
  try {
    prices = await loadPrices();
  } catch {
    if (state.choice !== choice) return false;
    throw new Error("Live prices are unavailable right now. Try again in a moment.");
  }
  if (state.choice !== choice) return false;
  const rate = prices.rates[coin];
  if (rate === undefined) throw new Error("Live prices are unavailable right now. Try again in a moment.");
  state.quote = { amount: dueInCoin(payload(), coin, rate), rate, live: prices.live, at: Date.now() };
  return true;
}

function currentAddress(): string {
  const id = state.network?.id as NetworkId | undefined;
  return (id && payload().r[id]) || "";
}

function renderPayment(): void {
  const network = state.network;
  const coin = state.coin;
  const quote = state.quote;
  if (!network || !coin || !quote) return;
  const address = currentAddress();
  const token = tokenFor(network, coin);

  const guard = byId("guardrail");
  const strong = document.createElement("strong");
  strong.textContent = f("Send {coin} on {network} only.", { coin, network: network.label });
  const body = document.createElement("span");
  body.textContent = token
    ? f("This address expects the {coin} token at {token}. Any other token, or {coin} on another network, does not reach the seller and usually cannot be recovered.", { coin, token })
    : f("{coin} sent on any other network does not reach the seller and usually cannot be recovered.", { coin });
  guard.replaceChildren(strong, body);

  const due = byId("due-amount");
  due.replaceChildren(coinIcon(coin, "coin-icon due-mark"), `${quote.amount} ${coin}`);
  byId("quote-note").textContent = quote.rate === null
    ? payload().z
      ? f("For {usd}. The amount stays the same until the time to pay runs out.", { usd: state.summary?.total ?? "" })
      : f("The seller set this amount in {coin}, so it does not change with the price.", { coin })
    : quote.live
      ? f(STABLECOINS.has(coin) ? "{usd} at {rate} per {coin}." : "{usd} at {rate} per {coin}. This amount holds for 15 minutes, then it is recalculated.", { usd: state.summary?.total ?? "", rate: formatUsd(quote.rate, quote.rate < 10 ? 4 : 2), coin })
      : f("Live prices are unavailable, so {coin} is priced at {rate}.", { coin, rate: formatUsd(quote.rate, 4) });
  byId("pay-address").textContent = address;

  const explorer = explorerLink(network, "address", address);
  const link = byId<HTMLAnchorElement>("pay-explorer");
  link.hidden = !explorer;
  if (explorer && network.explorer) {
    link.href = explorer;
    link.textContent = f("Follow this address on {explorer}", { explorer: network.explorer.name });
  }

  const uri = paymentUri({
    decimals: decimalsOf(network, coin),
    networkId: network.id as NetworkId,
    address,
    amount: quote.amount,
    tokenAddress: token,
    orderNumber: payload().o,
    reference: payload().f ?? null,
    label: payload().l,
    ...(network.chainId === null ? {} : { chainId: network.chainId }),
  });
  state.matrix = qrMatrix(uri);
  byId("qr-code").innerHTML = qrToSvg(state.matrix, { size: 232 });
  renderHandoff(uri, network, quote.amount, coin);
  renderWallets();
}

function onHandheld(): boolean {
  return window.matchMedia("(pointer: coarse)").matches && window.matchMedia("(max-width: 56.25em)").matches;
}

function renderHandoff(uri: string, network: Network, amount: string, coin: CoinId): void {
  const button = byId<HTMLAnchorElement>("open-wallet");
  const tappable = network.kind !== "TRON";
  button.hidden = !tappable;
  if (tappable) button.href = uri;
  const panel = button.parentElement;
  const figure = panel?.querySelector(".qr");
  if (panel && figure) {
    if (onHandheld()) panel.prepend(button);
    else figure.after(button);
  }
  byId("qr-caption").textContent = onHandheld() && tappable ? t("Or scan this from another device") : t("Scan with a wallet app");
  byId("prefill-note").textContent = network.kind === "TRON"
    ? f("TRON wallets read the address from the code but not the amount. Enter {amount} {coin} yourself.", { amount, coin })
    : t("Most wallets fill in the address and amount from the code. Check both against the figures above before you confirm.");
}

function walletRow(wallet: DetectedWallet): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "wallet";
  button.setAttribute("aria-pressed", String(state.connected?.wallet.id === wallet.id));
  const mark = wallet.icon ? document.createElement("img") : document.createElement("span");
  mark.className = "wallet-mark";
  if (mark instanceof HTMLImageElement && wallet.icon) {
    mark.src = wallet.icon;
    mark.alt = "";
  } else {
    mark.textContent = wallet.name.charAt(0).toUpperCase();
    mark.setAttribute("aria-hidden", "true");
  }
  const name = document.createElement("span");
  name.className = "wallet-name";
  name.textContent = wallet.kind === "evm" && wallet.id === "injected" ? t(wallet.name) : wallet.name;
  const hint = document.createElement("span");
  hint.className = "hint";
  hint.textContent = state.connected?.wallet.id === wallet.id ? t("Connected") : t("Installed");
  const text = document.createElement("span");
  text.className = "wallet-text";
  text.append(name, hint);
  button.append(mark, text);
  button.addEventListener("click", () => void chooseWallet(wallet));
  return button;
}

function renderWallets(): void {
  const network = state.network;
  if (!network) return;
  const wallets = railWallets(network, state.evmWallets);
  const list = byId("wallet-list");
  if (!wallets.length) {
    const empty = document.createElement("p");
    empty.className = "hint";
    empty.textContent = network.kind === "SOLANA"
      ? t("Solana is paid by scanning the code or opening it in your wallet app. Phantom, Solflare and most Solana wallets read the amount and the payment reference from it.")
      : f("No browser wallet for {network} was found in this browser. Use Scan or copy instead, or install a wallet extension and reload.", { network: network.label });
    list.replaceChildren(empty);
  } else {
    list.replaceChildren(...wallets.map(walletRow));
  }
  show("wallet-send", Boolean(state.connected) && network.kind !== "BITCOIN");
}

function walletStatus(message: string, tone: "info" | "danger" | "success" = "info"): void {
  const status = byId("wallet-status");
  status.className = `notice${tone === "info" ? "" : ` notice-${tone}`}`;
  status.textContent = message;
  status.hidden = false;
}

function errorText(error: unknown): string {
  if (error instanceof WalletError) return f(error.message, error.values);
  const shaped = error as { code?: number; message?: string } | null;
  if (shaped?.code === 4001) return t("You cancelled the request in your wallet.");
  return shaped?.message ? shaped.message : t("The payment could not be sent.");
}

async function chooseWallet(wallet: DetectedWallet): Promise<void> {
  const network = state.network;
  if (!network) return;
  try {
    if (wallet.kind === "unisat" || wallet.kind === "bitcoin") {
      await sendWith(wallet, "");
      return;
    }
    const account = wallet.kind === "tron" ? await connectTron(network) : await connectEvm(wallet);
    state.connected = { wallet, account };
    walletStatus(f("Connected {account}", { account }), "success");
    renderWallets();
  } catch (error) {
    walletStatus(errorText(error), "danger");
  }
}

async function orderForWallet(): Promise<PaymentOrder | null> {
  const network = state.network;
  const coin = state.coin;
  if (!network || !coin || !state.quote) return null;
  if (isExpired(payload())) {
    expire();
    return null;
  }
  if (state.quote.rate !== null && !STABLECOINS.has(coin) && !state.partial && Date.now() - state.quote.at > QUOTE_TTL_MS) {
    const { amount } = state.quote;
    await renew();
    if (state.quote?.amount !== amount) {
      walletStatus(t("The price moved while you were paying. Check the new amount and send again."), "danger");
      return null;
    }
  }
  return {
    network,
    mainnet: payload().c === "mainnet",
    to: currentAddress(),
    atomic: toAtomic(state.quote.amount, decimalsOf(network, coin)),
    token: tokenFor(network, coin),
  };
}

async function sendWith(wallet: DetectedWallet, account: string): Promise<void> {
  const button = byId<HTMLButtonElement>("wallet-send");
  button.disabled = true;
  try {
    const order = await orderForWallet();
    if (!order) return;
    walletStatus(t("Confirm the payment in your wallet..."));
    const txid = wallet.kind === "evm"
      ? await payEvm(wallet, account, order)
      : wallet.kind === "tron"
        ? await payTron(account, order)
        : await payBitcoin(wallet, order);
    showDone("sent", txid);
  } catch (error) {
    walletStatus(errorText(error), "danger");
  } finally {
    button.disabled = false;
  }
}

function startWatch(baseline: bigint | null): void {
  const { network, coin } = state;
  if (!network || !coin || !state.quote) return;
  const decimals = decimalsOf(network, coin);
  const watching = t("Watching for your payment. This page updates on its own.");
  const status = byId("watch-status");
  const unseen = network.kind === "MONERO";
  show("proof", unseen);
  // No browser extension pays in Monero.
  show("pay-methods", !unseen);
  if (unseen) document.querySelector<HTMLButtonElement>('[data-method="manual"]')?.click();
  status.classList.toggle("is-still", unseen);
  keepStarted(baseline);
  if (unseen) {
    status.textContent = t("Monero payments are private, so this page cannot see yours. The seller's wallet does, usually within minutes of sending.");
    return;
  }
  status.textContent = watching;
  state.stopWatch = watchDeposit({ network, address: currentAddress(), token: tokenFor(network, coin), baseline, reference: payload().f ?? null }, {
    onReading: (reading) => onReading(reading, decimals, coin),
    onBaseline: keepStarted,
    onSilence: (silence) => {
      status.classList.toggle("is-silent", silence !== null);
      status.textContent = silence === null ? watching : f(silence === "start"
        ? "{network} is not answering right now, so this page could not notice a payment. Wait a moment before you send."
        : "{network} is not answering right now. A payment you already sent is safe, and this page keeps checking.", { network: network.label });
    },
  });
}

interface Proof {
  id: string;
  key: string;
}

/** Asks the network about a private payment, with the two codes its sender has. */
async function readProof({ id, key }: Proof): Promise<{ arrived: bigint; confirmed: boolean }> {
  const [{ provenMoneroAmount }, { moneroTransaction }] = await Promise.all([import("@critorino/chains/monero"), import("@critorino/chains/monero-node")]);
  const found = await moneroTransaction({ urls: state.network!.rpcUrls }, id);
  if (!found) throw new WalletError("No Monero node knows that transaction ID yet. Check it, or wait a minute and try again.");
  const arrived = provenMoneroAmount(found.transaction, key, currentAddress());
  if (arrived <= 0n || found.transaction.unlock !== 0n) throw new WalletError("Those codes do not show a payment to this address. Copy both again from the payment's details.");
  return { arrived, confirmed: found.height !== null };
}

function showProof(proof: Proof, { arrived, confirmed }: { arrived: bigint; confirmed: boolean }): void {
  const { network, coin } = state;
  if (!network || !coin) return;
  const decimals = decimalsOf(network, coin);
  const expected = expectedFor(arrived, decimals);
  if (!isEnough(arrived, expected)) return onReading({ arrived, confirmed: confirmed ? arrived : 0n }, decimals, coin);
  showDone(confirmed ? "proven" : "seen", proof.id, { arrived, expected, decimals, coin, late: isExpired(payload()) });
  if (!confirmed) proveAgain(proof);
}

/** Nothing else can tell this page that a private payment was confirmed. */
function proveAgain(proof: Proof, pause = PROOF_AGAIN_MS): void {
  remember(payload(), { proof });
  window.clearTimeout(state.proofAgain);
  state.proofAgain = window.setTimeout(() => void readProof(proof).then((reading) => (reading.confirmed ? showProof(proof, reading) : proveAgain(proof)), () => proveAgain(proof)), pause);
}

async function checkProof(): Promise<void> {
  const { network, coin, quote } = state;
  const button = byId<HTMLButtonElement>("proof-check");
  const error = byId("proof-error");
  if (!network || !coin || !quote) return;
  error.textContent = "";
  button.disabled = true;
  button.textContent = t("Checking...");
  try {
    const proof = { id: byId<HTMLInputElement>("proof-id").value.trim().toLowerCase(), key: byId<HTMLInputElement>("proof-key").value };
    showProof(proof, await readProof(proof));
  } catch (problem) {
    const { name, message } = problem as Error;
    error.textContent = problem instanceof WalletError ? errorText(problem)
      : name === "MoneroError" && !message.includes("Update Critorino") ? t(message)
      : t("Monero is not answering right now. Wait a moment and try again.");
  } finally {
    button.disabled = false;
    button.textContent = t("Check my payment");
  }
}

function formatUnits(value: bigint, decimals: number): string {
  const scale = 10n ** BigInt(decimals);
  const fraction = (value % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${value / scale}.${fraction}` : String(value / scale);
}

function onReading({ arrived, confirmed }: WatchReading, decimals: number, coin: CoinId): void {
  if (arrived <= 0n || state.phase === "closed" || state.phase === "paid") return;
  const expected = expectedFor(arrived, decimals);
  if (isEnough(arrived, expected)) {
    if (!isEnough(confirmed, expected)) return showDone("seen", null);
    showDone("paid", null, { arrived, expected, decimals, coin, late: state.phase === "grace" });
    return;
  }
  state.partial = true;
  const amounts = { arrived: formatUnits(arrived, decimals), expected: formatUnits(expected, decimals), coin };
  byId("watch-status").textContent = state.phase === "grace"
    ? f("Received {arrived} {coin} of {expected}, after the link expired. Contact the seller before sending more.", amounts)
    : f("Received {arrived} {coin} of {expected}. Send the remaining {remaining} {coin} to the same address.", { ...amounts, remaining: formatUnits(expected - arrived, decimals) });
}

interface Arrival {
  arrived: bigint;
  expected: bigint;
  decimals: number;
  coin: CoinId;
  late: boolean;
}

function arrivalNote(arrival: Arrival | undefined): string {
  if (!arrival) return "";
  const notes: string[] = [];
  if (arrival.late) notes.push(t("It arrived after the link expired, so the seller may check the price before confirming."));
  if (isExcess(arrival.arrived, arrival.expected)) {
    notes.push(f("You sent {extra} {coin} more than asked. Ask the seller to send it back, and give them an address you control: a refund to an exchange's sending address can be lost.", {
      extra: formatUnits(arrival.arrived - arrival.expected, arrival.decimals),
      coin: arrival.coin,
    }));
  }
  return notes.join(" ");
}

const DONE = {
  sent: { title: "Payment sent", body: "Your wallet sent the payment. This page confirms it as soon as the network shows it." },
  seen: { title: "Payment seen", body: "The network has your payment and has not confirmed it yet. This page changes when it does." },
  paid: { title: "Payment received", body: "The payment has reached the seller's address. The seller confirms the order once the network finalises it." },
  proven: { title: "Payment proven", body: "The codes show that this payment reached the seller's address. Keep the transaction ID: the seller's wallet has it too." },
} as const;

function showDone(kind: keyof typeof DONE, txid: string | null, arrival?: Arrival): void {
  const { network } = state;
  if (!network) return;
  state.txid = txid ?? state.txid;
  const reference = state.txid ?? currentAddress();
  showOutcome({
    settled: kind === "paid" || kind === "proven",
    title: t(DONE[kind].title),
    body: t(DONE[kind].body),
    extra: arrivalNote(arrival),
    label: state.txid ? t("Transaction") : t("Address"),
    reference,
    href: explorerLink(network, state.txid ? "tx" : "address", reference),
  });
}

function offerReturn(): void {
  const target = payload().u;
  if (!target) return;
  let parsed: URL;
  try {
    parsed = new URL(target);
  } catch {
    return;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return;
  const link = byId<HTMLAnchorElement>("return-link");
  link.href = parsed.href;
  if (framed()) link.target = "_top";
  show("done-return", true);
  if (framed() || parsed.origin !== window.location.origin) return;

  const counter = byId("return-count");
  const stay = byId("return-stay");
  let left = RETURN_SECONDS;
  const render = (): void => { counter.textContent = f("Returning to the store in {seconds} s", { seconds: left }); };
  render();
  counter.hidden = false;
  stay.hidden = false;
  const timer = window.setInterval(() => {
    left -= 1;
    if (left > 0) {
      render();
      return;
    }
    window.clearInterval(timer);
    window.location.assign(parsed.href);
  }, 1000);
  stay.addEventListener("click", () => {
    window.clearInterval(timer);
    counter.hidden = true;
    stay.hidden = true;
  }, { once: true });
}

function receiptData(): ReceiptData {
  const order = payload();
  const network = state.network;
  const coin = state.coin;
  return {
    orderNumber: order.o,
    label: order.l,
    requested: state.summary?.total ?? "",
    summary: state.summary,
    coins: availableCoins(order).map((entry) => entry.coin),
    coin,
    amount: state.quote?.amount ?? null,
    networkLabel: network?.label ?? null,
    address: currentAddress() || null,
    tokenAddress: network && coin ? tokenFor(network, coin) : null,
    paymentUrl: state.paymentUrl,
    expiresAt: order.e,
  };
}

function saveName(extension: string): string {
  return `${safeFileName(payload().o)}-${state.coin ?? "request"}.${extension}`;
}

function formatDate(epochMs: number): string {
  return new Intl.DateTimeFormat(state.lang.region, { dateStyle: "medium", timeStyle: "short" }).format(epochMs);
}

function bindStatic(): void {
  bindMenus();
  bindCard(() => state.card);
  bindSwap();
  document.querySelectorAll<HTMLButtonElement>("[data-copy]").forEach((button) => {
    bindCopy(button, () => (button.dataset["copy"] === "amount" ? state.quote?.amount ?? "" : currentAddress()), { done: t("Copied."), failed: t("Copying failed. Select the text instead.") });
  });
  document.querySelectorAll<HTMLButtonElement>("[data-method]").forEach((tab) => {
    tab.addEventListener("click", () => {
      document.querySelectorAll<HTMLButtonElement>("[data-method]").forEach((other) => other.setAttribute("aria-pressed", String(other === tab)));
      document.querySelectorAll<HTMLElement>("[data-panel]").forEach((panel) => { panel.hidden = panel.dataset["panel"] !== tab.dataset["method"]; });
    });
  });
  byId("change-coin").addEventListener("click", () => {
    resetPayment();
    const coins = byId("coin-grid").querySelectorAll("input");
    show("step-coin", coins.length > 1);
    glideTo(byId("step-coin"));
  });
  byId("proof-check").addEventListener("click", () => void checkProof());
  byId("wallet-send").addEventListener("click", () => {
    if (state.connected) void sendWith(state.connected.wallet, state.connected.account);
  });
  byId("save-pdf").addEventListener("click", () => {
    closeMenus();
    if (state.matrix) download(receiptPdf(receiptData(), state.matrix, { t, formatDate }), saveName("pdf"), "application/pdf");
  });
  byId("save-html").addEventListener("click", () => {
    closeMenus();
    download(receiptHtml(receiptData(), state.matrix, { t, formatDate }), saveName("html"), "text/html");
  });
  byId("save-qr").addEventListener("click", () => {
    closeMenus();
    if (state.matrix) void qrPng(state.matrix).then((blob) => download(blob, saveName("png"), "image/png"));
  });
  watchEvmWallets((wallets) => {
    state.evmWallets = wallets;
    if (state.phase === "paying") renderWallets();
  });
  window.addEventListener("hashchange", () => window.location.reload());
  // A page the browser brings back whole, as after the card page, would go on from where it stopped.
  window.addEventListener("pageshow", (event) => { if (event.persisted) window.location.reload(); });
}

void boot();
