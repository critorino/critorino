import { detectAddress, type DetectedAddress } from "@critorino/chains/addresses";
import { carries, networksFor, sellableNetworks, type Network } from "@critorino/core/networks";
import {
  availableCoins,
  buildPaymentUrl,
  COIN_RAILS,
  coinLabel,
  createPayload,
  type AddressMap,
  type ChainEnv,
  type CoinId,
  type NetworkId,
  type PaymentPayload,
} from "@critorino/core/paylink";
import { formatMoney, orderSummary, type Currency } from "@critorino/core/summary";
import { normaliseIssued, openConflicts, pruneIssued, type IssuedLink } from "@critorino/core/reuse";

import { bindMenus, byId, complain, glideTo, typedAmount } from "../lib/dom.ts";
import { coinIcon, icon, mountIcons, networkIcon } from "../lib/icons.ts";
import { mountDetails, type DetailsForm } from "../lib/order-details.ts";
import { explain, f, moneyLocale, pageLocale, t } from "../lib/page-language.ts";
import { ownDevice, rememberRequest } from "../lib/recent.ts";
import { bindShare, renderShare, shareResult, type ShareResult } from "../lib/share.ts";
import { native } from "../lib/native.ts";
import { mountPayOptions, type PayOptions } from "../lib/pay-options.ts";
import { BASE, cardApiFrom, linkHomeFor, rampApiFrom, servedConfig, swapApiFrom } from "../lib/site.ts";
import { markProgress } from "../lib/summary.ts";
import { mountToolLinks } from "../lib/tools.ts";
import { forget, keep, recall } from "../lib/store.ts";

const STORE_KEY = "critorino.request.v1";
const ISSUED_KEY = "critorino.request.issued.v1";

interface Remembered {
  name: string;
  addresses: AddressMap;
}

interface WalletRow {
  root: HTMLElement;
  field: HTMLInputElement;
  chips: HTMLElement;
  note: HTMLElement;
  detected: DetectedAddress | null;
  invalid: boolean;
  off: Set<NetworkId>;
}

const state = {
  issued: [] as IssuedLink[],
  reuseWarned: "",
  own: false,
  env: "mainnet" as ChainEnv,
  networks: [] as Network[],
  origin: `${window.location.origin}${BASE}`,
  details: null as DetailsForm | null,
  result: null as ShareResult | null,
  wallets: [] as WalletRow[],
  options: null as PayOptions | null,
};

const input = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);
const select = (id: string): HTMLSelectElement => byId<HTMLSelectElement>(id);

function currency(): Currency {
  return select("req-currency").value as Currency;
}

function enteredAddresses(): AddressMap {
  const map: AddressMap = {};
  for (const row of state.wallets) {
    if (!row.detected) continue;
    for (const network of row.detected.networks) if (!row.off.has(network) && !map[network]) map[network] = row.detected.address;
  }
  return map;
}

function duplicateNetwork(): NetworkId | null {
  const seen = new Set<NetworkId>();
  for (const row of state.wallets) {
    for (const network of row.detected?.networks ?? []) {
      if (row.off.has(network)) continue;
      if (seen.has(network)) return network;
      seen.add(network);
    }
  }
  return null;
}

function coinsFor(id: NetworkId): CoinId[] {
  const network = state.networks.find((entry) => entry.id === id);
  return (Object.keys(COIN_RAILS) as CoinId[]).filter((coin) => COIN_RAILS[coin].includes(id) && network !== undefined && carries(network, coin));
}

function describe(row: WalletRow): string {
  const networks = row.detected?.networks ?? [];
  const on = networks.filter((network) => !row.off.has(network));
  const coins = [...new Set(on.flatMap(coinsFor))];
  if (!on.length) return t("Every network is off for this address. Tap one to accept it.");
  return f(networks.length > 1 ? "Takes {coins}. Same address on each network; tap one to leave it out." : "Takes {coins}.", { coins: coins.join(", ") });
}

function renderWallet(row: WalletRow): void {
  row.chips.replaceChildren(...(row.detected?.networks ?? []).map((network) => {
    const chip = document.createElement("button");
    chip.type = "button";
    chip.className = "net-chip";
    chip.append(networkIcon(network), labelOf(network));
    chip.setAttribute("aria-pressed", String(!row.off.has(network)));
    chip.addEventListener("click", () => {
      if (row.off.has(network)) row.off.delete(network);
      else row.off.add(network);
      renderWallet(row);
      changed();
    });
    return chip;
  }));
  row.note.classList.toggle("is-error", row.invalid);
  if (!row.invalid) row.note.textContent = row.detected ? describe(row) : state.wallets[0] === row ? t("Bitcoin, any EVM network, TRON, Solana or Monero. The networks it works on appear here.") : "";
  row.field.toggleAttribute("aria-invalid", row.invalid);
  for (const each of state.wallets) each.root.querySelector<HTMLElement>(".wallet-remove")!.hidden = state.wallets.length < 2;
}

function detect(row: WalletRow, strict: boolean): void {
  const value = row.field.value.trim();
  row.invalid = false;
  if (!value) {
    row.detected = null;
  } else {
    try {
      const found = detectAddress(value, state.env, state.networks.map((network) => network.id as NetworkId));
      if (row.detected?.address !== found.address) row.off.clear();
      row.detected = found;
      if (strict) row.field.value = found.address;
    } catch (error) {
      row.detected = null;
      if (strict) {
        row.invalid = true;
        row.note.textContent = explain(error);
      }
    }
  }
  renderWallet(row);
}

function addWallet(value = "", off: NetworkId[] = []): WalletRow {
  const root = document.createElement("div");
  root.className = "wallet-row";
  const line = document.createElement("div");
  line.className = "field wallet-input";
  const field = document.createElement("input");
  field.autocomplete = "off";
  field.spellcheck = false;
  field.setAttribute("autocapitalize", "off");
  field.setAttribute("aria-label", t("Wallet address"));
  field.placeholder = state.env === "mainnet" ? t("Paste a wallet address: bc1..., 0x..., T... or Solana") : t("Paste a test-network address: tb1..., 0x..., T... or Solana");
  field.value = value;
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "button button-icon wallet-remove";
  remove.setAttribute("aria-label", t("Remove this wallet"));
  remove.append(icon("close"));
  line.append(field, remove);
  const chips = document.createElement("div");
  chips.className = "net-chips";
  const note = document.createElement("p");
  note.className = "wallet-note";
  root.append(line, chips, note);
  const row: WalletRow = { root, field, chips, note, detected: null, invalid: false, off: new Set(off) };
  field.addEventListener("input", () => { detect(row, false); changed(); });
  field.addEventListener("change", () => { detect(row, true); changed(); });
  remove.addEventListener("click", () => {
    state.wallets = state.wallets.filter((entry) => entry !== row);
    root.remove();
    state.wallets.forEach(renderWallet);
    changed();
  });
  state.wallets.push(row);
  byId("wallets").append(root);
  detect(row, Boolean(value));
  return row;
}

function renderWallets(saved: AddressMap = {}): void {
  const current = state.wallets.map((row) => ({ value: row.field.value, off: [...row.off] }));
  state.wallets = [];
  byId("wallets").replaceChildren();
  const groups = new Map<string, NetworkId[]>();
  for (const [network, address] of Object.entries(saved) as [NetworkId, string][]) groups.set(address, [...(groups.get(address) ?? []), network]);
  const rows = current.some((entry) => entry.value.trim())
    ? current
    : [...groups].map(([value, kept]) => ({ value, kept }));
  if (!rows.length) addWallet();
  for (const entry of rows) {
    const row = addWallet(entry.value, "off" in entry ? entry.off : []);
    if ("kept" in entry && row.detected) {
      for (const network of row.detected.networks) if (!entry.kept.includes(network)) row.off.add(network);
      renderWallet(row);
    }
  }
}

function refreshChoices(): void {
  const addresses = enteredAddresses();
  const coinSelect = select("req-coin");
  const priced = currency();
  const offered = (Object.keys(COIN_RAILS) as CoinId[]).filter((coin) => COIN_RAILS[coin].some((rail) => addresses[rail] && coinsFor(rail).includes(coin)));
  const chosen = priced === "USD" ? coinSelect.value : priced;
  coinSelect.replaceChildren(
    ...(priced === "USD" ? [new Option(t("Any coin they like"), "")] : []),
    ...offered.filter((coin) => priced === "USD" || coin === priced).map((coin) => new Option(coinLabel(coin), coin)),
  );
  coinSelect.value = offered.includes(chosen as CoinId) ? chosen : coinSelect.options[0]?.value ?? "";
  coinSelect.disabled = priced !== "USD";

  const coin = coinSelect.value as CoinId | "";
  const networkSelect = select("req-network");
  const previous = networkSelect.value;
  const rails = coin ? COIN_RAILS[coin].filter((rail) => addresses[rail] && coinsFor(rail).includes(coin)) : [];
  networkSelect.replaceChildren(new Option(rails.length > 1 ? t("Any of these") : t("Any"), ""), ...rails.map((rail) => new Option(labelOf(rail), rail)));
  networkSelect.value = rails.includes(previous as NetworkId) ? previous : "";
  networkSelect.disabled = rails.length < 2;

  byId("req-currency-hint").textContent = priced === "USD"
    ? t("The customer pays the dollar amount in the coin they pick, at the price when they open the link.")
    : f("The customer pays exactly this many {coin}. Add a {coin} address above if the list is empty.", { coin: priced });
  state.details?.refresh();
  state.options?.refresh();
  renderPreview();
}

function labelOf(id: NetworkId): string {
  return state.networks.find((network) => network.id === id)?.label ?? id;
}

function expiry(): number | null {
  const choice = select("req-expiry").value;
  if (!choice) return null;
  if (choice === "custom") {
    const at = input("req-expiry-date").value;
    const epoch = at ? new Date(at).getTime() : Number.NaN;
    if (!Number.isFinite(epoch) || epoch <= Date.now()) throw new Error(t("Pick a date and time in the future."));
    return epoch;
  }
  return Date.now() + Number(choice) * 1000;
}

function buildPayload(): PaymentPayload {
  if (state.wallets.some((row) => row.invalid)) throw new Error(t("Fix the highlighted wallet address first."));
  const duplicate = duplicateNetwork();
  if (duplicate) throw new Error(f("{network} has two addresses. Tap it off on one of them.", { network: labelOf(duplicate) }));
  const addresses = enteredAddresses();
  if (!Object.keys(addresses).length) throw new Error(t("Paste at least one wallet address."));
  const priced = currency();
  const coin = (select("req-coin").value || null) as CoinId | null;
  const amount = typedAmount("req-amount");
  const optional = (id: string): string | null => input(id).value.trim() || null;
  return createPayload({
    ...(state.details?.read() ?? {}),
    amountUsd: priced === "USD" ? amount : null,
    amountCoin: priced === "USD" ? null : amount,
    label: input("req-name").value,
    addresses,
    index: 0,
    chainEnv: state.env,
    expiresAt: expiry(),
    coin: priced === "USD" ? coin : priced,
    network: (select("req-network").value || null) as NetworkId | null,
    returnUrl: optional("req-return"),
    language: select("req-lang").value || null,
    localAmount: optional("req-local"),
    ...(optional("req-ref") ? { orderNumber: optional("req-ref") ?? "" } : {}),
    card: state.options?.card() ?? null,
    conversions: state.options?.conversions() ?? true,
  });
}

function setText(id: string, text: string | null): void {
  const node = byId(id);
  node.hidden = !text;
  node.textContent = text ?? "";
}

function renderPreview(): void {
  const priced = currency();
  const details = state.details?.read();
  setText("pv-title", details?.title ?? null);
  setText("pv-note", details?.note ?? null);
  byId("pv-name").textContent = input("req-name").value.trim() || t("Your name");
  const amount = typedAmount("req-amount");
  let total = priced === "USD" ? formatMoney("0", priced, moneyLocale) : `0 ${priced}`;
  try {
    if (amount && Number(amount) > 0) total = formatMoney(amount, priced, moneyLocale);
  } catch {
    total = amount;
  }
  byId("pv-amount").textContent = total;
  byId("bar-amount").textContent = total;
  byId("side-preview").querySelector(".preview-card")?.classList.toggle("is-filled", Boolean(amount && input("req-name").value.trim()));
  markProgress(byId("request-form"), {
    who: Boolean(input("req-name").value.trim()) && state.wallets.some((row) => row.detected && !row.invalid),
    amount: Number(amount) > 0,
  });

  let summary = null;
  try {
    summary = orderSummary(buildPayload(), moneyLocale);
  } catch {
    summary = null;
  }
  const table = byId("pv-summary");
  table.hidden = !summary?.lines.length;
  if (summary?.lines.length) {
    byId("pv-lines").replaceChildren(...[
      ...summary.lines.map((line) => [line.quantity > 1 ? `${line.name} × ${line.quantity}` : line.name, line.total]),
      ...summary.adjustments.map((entry) => [t(entry.label), entry.amount]),
    ].map(([name, value]) => {
      const row = document.createElement("tr");
      const head = document.createElement("th");
      head.scope = "row";
      head.textContent = name ?? "";
      const cell = document.createElement("td");
      cell.className = "num figure";
      cell.textContent = value ?? "";
      row.append(head, cell);
      return row;
    }));
    byId("pv-total").textContent = summary.total;
  }

  const coins = byId("pv-coins");
  const addresses = enteredAddresses();
  const pinned = (select("req-coin").value || null) as CoinId | null;
  const offered = availableCoins({ v: 1, o: "X", l: "x", a: 1, e: null, c: state.env, i: 0, r: addresses, ...(pinned ? { k: pinned } : {}) });
  coins.replaceChildren(...(offered.length
    ? offered.map(({ coin, rails }) => {
      const chip = document.createElement("span");
      chip.className = "chip coin-chip";
      const name = document.createElement("b");
      name.textContent = coin;
      const networks = rails.map(labelOf).join(", ");
      chip.title = f("{coin} on {networks}", { coin, networks });
      chip.setAttribute("aria-label", chip.title);
      const marks = document.createElement("span");
      marks.className = "rail-marks";
      marks.setAttribute("aria-hidden", "true");
      marks.append(...rails.map((rail) => networkIcon(rail)));
      chip.append(coinIcon(coin), name, marks);
      return chip;
    })
    : [Object.assign(document.createElement("span"), { className: "hint", textContent: t("Paste a wallet address to accept coins.") })]));
}

function remembered(): Remembered | null {
  const raw = recall<Remembered>(STORE_KEY);
  return raw && typeof raw.name === "string" && raw.addresses && typeof raw.addresses === "object" ? raw : null;
}

function persist(): void {
  if (!input("req-remember").checked) return;
  keep(STORE_KEY, { name: input("req-name").value.trim(), addresses: enteredAddresses() });
  keep(ISSUED_KEY, state.issued);
  byId("req-forget").hidden = false;
}

function loadIssued(): void {
  state.issued = pruneIssued(normaliseIssued(recall(ISSUED_KEY)), Date.now());
}

function shortAddress(address: string): string {
  return address.length > 16 ? `${address.slice(0, 8)}...${address.slice(-6)}` : address;
}

function reuseWarning(payload: PaymentPayload, replacing: string | null): string | null {
  const conflicts = openConflicts(state.issued, payload.r, Date.now(), replacing);
  if (!conflicts.length) return null;
  const signature = JSON.stringify(conflicts.map((conflict) => [conflict.network, conflict.address, conflict.link.order]));
  if (state.reuseWarned === signature) return null;
  state.reuseWarned = signature;
  const first = conflicts[0];
  if (!first) return null;
  const until = first.link.expiresAt ? f("until {date}", { date: new Date(first.link.expiresAt).toLocaleString(pageLocale) }) : t("with no deadline");
  return f("{network} address {address} is on another link you made here, still open {until}. Two open links on one address cannot be told apart when paid. Use a fresh address from your wallet, or press Create again to make it anyway.", { network: labelOf(first.network), address: shortAddress(first.address), until });
}

function recordIssued(payload: PaymentPayload, replacing: string | null): void {
  state.issued = [
    ...pruneIssued(state.issued, Date.now()).filter((link) => link.order !== replacing),
    { order: payload.o, addresses: payload.r, expiresAt: payload.e, createdAt: Date.now() },
  ];
}

function showResult(visible: boolean): void {
  byId("link-result").hidden = !visible;
  byId("side-preview").hidden = visible;
}

function setSubmitLabels(update: boolean): void {
  byId("req-submit").textContent = update ? t("Update payment link") : t("Create payment link");
  byId("bar-submit").textContent = update ? t("Update link") : t("Create link");
}

function changed(): void {
  refreshChoices();
  if (!state.result) return;
  byId("result-stale").hidden = false;
  byId("link-result").classList.add("is-stale");
  setSubmitLabels(true);
}

function reportError(message: string): void {
  complain(byId("req-error"), message);
}

function create(event: SubmitEvent): void {
  event.preventDefault();
  byId("req-error").textContent = "";
  try {
    const payload = buildPayload();
    const replacing = state.result?.payload.o ?? null;
    const warning = reuseWarning(payload, replacing);
    if (warning) {
      reportError(warning);
      return;
    }
    const url = buildPaymentUrl(state.origin, payload);
    state.result = shareResult(payload, url);
    recordIssued(payload, replacing);
    persist();
    if (state.own) void rememberRequest(payload, url, state.networks, replacing);
    renderShare(state.result);
    byId("result-note").textContent = state.own ? t("It is on this app's first screen, where you can see when it is paid.") : payload.e
      ? f("The link stops accepting payment on {date}. Nothing was saved on this site; keep the link or the PDF.", { date: new Date(payload.e).toLocaleString(pageLocale) })
      : t("The link has no deadline. Nothing was saved on this site; keep the link or the PDF.");
    byId("result-stale").hidden = true;
    byId("link-result").classList.remove("is-stale");
    showResult(true);
    setSubmitLabels(false);
    const holder = byId("link-result");
    const box = holder.getBoundingClientRect();
    if (box.top < 0 || box.bottom > window.innerHeight) glideTo(holder, "start");
  } catch (problem) {
    reportError(explain(problem));
  }
}

async function boot(): Promise<void> {
  loadIssued();
  mountIcons();
  bindMenus();
  state.options = mountPayOptions(byId("pay-options"), {
    amount: () => typedAmount("req-amount"),
    currency,
    hasPolygon: () => Boolean(enteredAddresses().POLYGON),
    addPolygon: t("Cards pay out in USDC on Polygon. Paste an EVM (0x) address and keep Polygon on."),
  });
  const served = await servedConfig();
  void mountToolLinks(rampApiFrom(served));
  state.own = ownDevice(served);
  if (state.own) input("req-remember").checked = true;
  if (served) {
    state.env = served.chainEnv;
    const mainnet = served.chainEnv === "mainnet";
    state.options?.setServices({ cardApi: mainnet ? cardApiFrom(served) : null, conversions: mainnet && Boolean(swapApiFrom(served)) });
    state.origin = linkHomeFor({ linkHome: "auto", checkoutUrl: null }, { publicUrl: served.publicUrl ?? null, served: true, env: served.chainEnv }).origin;
  } else {
    byId("env-field").hidden = false;
    if (native()) state.origin = linkHomeFor({ linkHome: "auto", checkoutUrl: null }, { publicUrl: null, served: false, env: state.env }).origin;
    state.options?.setServices({ cardApi: cardApiFrom(null), conversions: Boolean(swapApiFrom(null)) });
  }
  const saved = remembered();
  const applyEnv = (): void => {
    state.networks = sellableNetworks(networksFor(state.env));
    byId("env-tag").hidden = state.env === "mainnet";
    renderWallets(saved?.addresses ?? {});
    refreshChoices();
  };
  select("req-env").value = state.env;
  select("req-env").addEventListener("change", () => {
    state.env = select("req-env").value as ChainEnv;
    applyEnv();
  });
  if (saved) {
    input("req-name").value = saved.name;
    input("req-remember").checked = true;
    byId("req-forget").hidden = false;
  }
  state.details = mountDetails(byId("req-details"), { currency, amountInput: input("req-amount"), onChange: renderPreview });
  applyEnv();

  select("req-currency").addEventListener("change", refreshChoices);
  select("req-coin").addEventListener("change", refreshChoices);
  select("req-expiry").addEventListener("change", () => { byId("expiry-date-field").hidden = select("req-expiry").value !== "custom"; });
  for (const id of ["req-name", "req-amount"]) input(id).addEventListener("input", changed);
  byId("request-form").addEventListener("change", (event) => {
    if (!(event.target as HTMLElement).closest(".wallets")) changed();
  });
  byId("wallet-add").addEventListener("click", () => addWallet().field.focus());
  byId("result-new").addEventListener("click", () => showResult(false));
  byId("req-forget").addEventListener("click", () => {
    forget(STORE_KEY);
    forget(ISSUED_KEY);
    input("req-remember").checked = false;
    byId("req-forget").hidden = true;
  });
  byId<HTMLFormElement>("request-form").addEventListener("submit", create);
  bindShare(() => state.result);
}

void boot();
