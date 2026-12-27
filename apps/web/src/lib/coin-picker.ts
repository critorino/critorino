import { networkName } from "@critorino/core/network-names";
import { markOf } from "./icons.ts";
import { t } from "./page-language.ts";

export interface PickerCoin {
  id: string;
  ticker: string;
  network: string;
  name: string;
  memo: boolean;
}

export interface CoinPicker {
  value(): PickerCoin | null;
  set(id: string | null): void;
  setCoins(coins: PickerCoin[]): void;
  focus(): void;
  setDisabled(disabled: boolean): void;
}

const POPULAR = ["btc:btc", "eth:eth", "usdt:trx", "usdc:eth", "sol:sol", "xmr:xmr", "ltc:ltc", "usdt:eth", "bnb:bsc", "doge:doge", "xrp:xrp", "ton:ton"];
const LIMIT = 80;

export function coinMark(ticker: string, symbol?: string): HTMLSpanElement {
  const mark = document.createElement("span");
  mark.className = "coin-mark";
  mark.setAttribute("aria-hidden", "true");
  mark.append(symbol ?? markOf(ticker) ?? ticker.toUpperCase().slice(0, 1));
  return mark;
}

export function currencySymbol(code: string): string {
  try {
    const symbol = new Intl.NumberFormat("en", { style: "currency", currency: code, currencyDisplay: "narrowSymbol" }).formatToParts(0).find((part) => part.type === "currency")?.value ?? "";
    return symbol.length <= 2 ? symbol : code.slice(0, 1);
  } catch {
    return code.slice(0, 1);
  }
}

function rank(coin: PickerCoin, query: string): number {
  const ticker = coin.ticker.toLowerCase();
  const name = coin.name.toLowerCase();
  const network = networkName(coin.network).toLowerCase();
  if (ticker === query) return 0;
  if (ticker.startsWith(query)) return 1;
  if (name.startsWith(query)) return 2;
  if (name.includes(query) || network.startsWith(query)) return 3;
  return -1;
}

export interface PickerOptions {
  label: string;
  onChange: (coin: PickerCoin | null) => void;
  popular?: readonly string[];
  search?: string;
  detail?: (coin: PickerCoin) => string;
  tag?: (coin: PickerCoin) => string | null;
  symbol?: (coin: PickerCoin) => string;
  title?: (coin: PickerCoin) => string;
  /** The drawing beside each entry, or null for none. */
  mark?: (coin: PickerCoin) => HTMLElement | null;
  /** Translates the picker's own words, where the page is not the one that does it. */
  say?: (text: string) => string;
  /** Short lists need no search. */
  plain?: () => boolean;
}

function words(title: string, under: string): HTMLSpanElement {
  const text = document.createElement("span");
  text.className = "picker-text";
  const strong = document.createElement("strong");
  strong.textContent = title;
  text.append(strong);
  if (under && under !== title) {
    const small = document.createElement("small");
    small.textContent = under;
    text.append(small);
  }
  return text;
}

export function createCoinPicker(host: HTMLElement, options: PickerOptions): CoinPicker {
  const popular = options.popular ?? POPULAR;
  const detail = options.detail ?? ((coin: PickerCoin) => networkName(coin.network));
  const tag = options.tag ?? ((coin: PickerCoin) => networkName(coin.network));
  const say = options.say ?? t;
  const title = options.title ?? ((coin: PickerCoin) => coin.ticker.toUpperCase().replace(/-BSC$/, ""));
  const mark = options.mark ?? ((coin: PickerCoin) => coinMark(coin.ticker, options.symbol?.(coin)));
  let coins: PickerCoin[] = [];
  let chosen: PickerCoin | null = null;
  let shown: PickerCoin[] = [];
  let active = 0;
  const listId = `${host.id || "coin"}-list`;

  host.classList.add("picker");
  const button = document.createElement("button");
  button.type = "button";
  button.className = "picker-button";
  button.setAttribute("aria-haspopup", "listbox");
  button.setAttribute("aria-expanded", "false");
  const panel = document.createElement("div");
  panel.className = "picker-panel";
  panel.hidden = true;
  const search = document.createElement("input");
  search.className = "picker-search";
  search.type = "search";
  search.autocomplete = "off";
  search.spellcheck = false;
  search.placeholder = options.search ?? say("Search by name or ticker");
  search.setAttribute("role", "combobox");
  search.setAttribute("aria-label", options.label);
  search.setAttribute("aria-controls", listId);
  search.setAttribute("aria-expanded", "true");
  const list = document.createElement("ul");
  list.className = "picker-list";
  list.id = listId;
  list.setAttribute("role", "listbox");
  list.setAttribute("aria-label", options.label);
  const empty = document.createElement("p");
  empty.className = "picker-empty";
  panel.append(search, list, empty);
  host.replaceChildren(button, panel);

  function paintButton(): void {
    button.replaceChildren();
    if (!chosen) {
      const placeholder = document.createElement("span");
      placeholder.className = "picker-placeholder";
      placeholder.textContent = say("Choose");
      button.append(placeholder);
    } else {
      button.append(...[mark(chosen)].filter((drawing) => drawing !== null), words(title(chosen), detail(chosen)));
    }
    const chevron = document.createElement("span");
    chevron.className = "picker-chevron";
    chevron.setAttribute("aria-hidden", "true");
    button.append(chevron);
    button.setAttribute("aria-label", `${options.label}: ${chosen ? `${[chosen.name, title(chosen), detail(chosen)].filter((part, index, all) => part && all.indexOf(part) === index).join(", ")}` : say("none chosen")}`);
  }

  function filter(): void {
    const query = search.value.trim().toLowerCase();
    if (!query) {
      const first = popular.map((id) => coins.find((coin) => coin.id === id)).filter((coin): coin is PickerCoin => Boolean(coin));
      shown = [...first, ...coins.filter((coin) => !popular.includes(coin.id))].slice(0, LIMIT);
    } else {
      shown = coins
        .map((coin) => ({ coin, score: rank(coin, query) }))
        .filter((entry) => entry.score >= 0)
        .sort((a, b) => a.score - b.score || a.coin.ticker.length - b.coin.ticker.length)
        .slice(0, LIMIT)
        .map((entry) => entry.coin);
    }
    active = 0;
    paintList();
  }

  function paintList(): void {
    list.replaceChildren(...shown.map((coin, index) => {
      const item = document.createElement("li");
      item.id = `${listId}-${index}`;
      item.className = "picker-option";
      item.setAttribute("role", "option");
      item.setAttribute("aria-selected", String(index === active));
      if (chosen?.id === coin.id) item.dataset["current"] = "";
      item.append(...[mark(coin)].filter((drawing) => drawing !== null), words(title(coin), coin.name));
      const label = tag(coin);
      if (label) {
        const network = document.createElement("span");
        network.className = "picker-network";
        network.textContent = label;
        item.append(network);
      }
      item.addEventListener("mousedown", (event) => event.preventDefault());
      item.addEventListener("click", () => pick(coin));
      return item;
    }));
    empty.hidden = shown.length > 0;
    empty.textContent = coins.length ? say("No coin matches that search.") : say("Loading…");
    search.setAttribute("aria-activedescendant", shown.length ? `${listId}-${active}` : "");
  }

  function move(step: number): void {
    if (!shown.length) return;
    active = (active + step + shown.length) % shown.length;
    for (const [index, item] of Array.from(list.children).entries()) item.setAttribute("aria-selected", String(index === active));
    search.setAttribute("aria-activedescendant", `${listId}-${active}`);
    list.children[active]?.scrollIntoView({ block: "nearest" });
  }

  function open(): void {
    const plain = options.plain?.() ?? false;
    panel.classList.toggle("is-plain", plain);
    // Still takes the arrow keys, without calling up the keyboard of a phone.
    search.readOnly = plain;
    search.inputMode = plain ? "none" : "search";
    panel.hidden = false;
    host.classList.add("is-open");
    button.setAttribute("aria-expanded", "true");
    search.value = "";
    filter();
    if (chosen) {
      const at = shown.findIndex((coin) => coin.id === chosen?.id);
      if (at > 0) move(at);
    }
    search.focus({ preventScroll: true });
    panel.scrollIntoView({ block: "nearest" });
  }

  function close(refocus = true): void {
    if (panel.hidden) return;
    panel.hidden = true;
    host.classList.remove("is-open");
    button.setAttribute("aria-expanded", "false");
    if (refocus) button.focus();
  }

  function pick(coin: PickerCoin): void {
    chosen = coin;
    paintButton();
    close();
    options.onChange(coin);
  }

  button.addEventListener("click", () => (panel.hidden ? open() : close()));
  button.addEventListener("keydown", (event) => {
    if (panel.hidden && (event.key === "ArrowDown" || event.key === "ArrowUp")) { event.preventDefault(); open(); }
  });
  search.addEventListener("input", filter);
  search.addEventListener("keydown", (event) => {
    if (event.key === "ArrowDown") { event.preventDefault(); move(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); move(-1); }
    else if (event.key === "Enter") { event.preventDefault(); const coin = shown[active]; if (coin) pick(coin); }
    else if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); close(); }
    else if (event.key === "Tab") close(false);
  });
  document.addEventListener("pointerdown", (event) => {
    if (!host.contains(event.target as Node)) close(false);
  });
  paintButton();

  return {
    value: () => chosen,
    set(id) {
      chosen = id ? coins.find((coin) => coin.id.toLowerCase() === id.toLowerCase()) ?? null : null;
      paintButton();
    },
    setCoins(next) {
      coins = next;
      if (chosen && !coins.some((coin) => coin.id === chosen?.id)) chosen = null;
      paintButton();
      if (!panel.hidden) filter();
    },
    focus: () => button.focus(),
    setDisabled(disabled) {
      button.disabled = disabled;
      if (disabled) close(false);
    },
  };
}
