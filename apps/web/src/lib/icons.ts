import type { CoinId, NetworkId } from "@critorino/core/paylink";

const ICONS = {
  overview: `<rect x="4" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5"/>`,
  people: `<circle cx="9" cy="8" r="3.5"/><path d="M2.5 19.5c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M15.5 4.9a3.5 3.5 0 0 1 0 6.2"/><path d="M18 14.6c2 .8 3.2 2.5 3.5 4.9"/>`,
  treasury: `<path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3.5"/><path d="M4 7.5v10A2.5 2.5 0 0 0 6.5 20H20V8.5H6.5A2.5 2.5 0 0 1 4 6"/><circle cx="16" cy="14.25" r="1.25"/>`,
  payments: `<path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 1 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 1 0 5.66 5.66l1-1"/>`,
  activity: `<path d="M3 12h4l3-7 4 14 3-7h4"/>`,
  keys: `<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9"/><path d="M16.5 5.5l3 3"/><path d="M14 8l2 2"/>`,
  settings: `<path d="M4 7h9"/><path d="M17 7h3"/><path d="M4 17h3"/><path d="M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>`,
  help: `<circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.7.4-1.2.9-1.2 1.7v.4"/><path d="M12 17h.01"/>`,
  lock: `<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>`,
  refresh: `<path d="M20 12a8 8 0 1 1-2.34-5.66"/><path d="M20 4v4h-4"/>`,
  eye: `<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>`,
  "eye-off": `<path d="M4 4l16 16"/><path d="M10.6 5.6A9 9 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a17 17 0 0 1-2.7 3.5"/><path d="M6.6 6.9C4 8.6 2.5 12 2.5 12S6 18.5 12 18.5a8.7 8.7 0 0 0 4.6-1.3"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>`,
  copy: `<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>`,
  menu: `<path d="M4 7h16"/><path d="M4 12h16"/><path d="M4 17h16"/>`,
  plus: `<path d="M12 5v14"/><path d="M5 12h14"/>`,
  move: `<path d="M7 17L17 7"/><path d="M8 7h9v9"/>`,
  exchange: `<path d="M4 8h14l-3.5-3.5"/><path d="M20 16H6l3.5 3.5"/>`,
  share: `<path d="M12 15V3"/><path d="M8 7l4-4 4 4"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/>`,
  download: `<path d="M12 4v11"/><path d="M7 10l5 5 5-5"/><path d="M5 20h14"/>`,
  external: `<path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>`,
  clock: `<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`,
  shield: `<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>`,
  chevron: `<path d="M9 6l6 6-6 6"/>`,
  close: `<path d="M6 6l12 12"/><path d="M18 6L6 18"/>`,
  check: `<path d="M5 12.5l4.5 4.5L19 7.5"/>`,
  card: `<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><path d="M6.5 14.75h4"/>`,
  cursor: `<path d="M5.5 3.5l13 6.5-5.5 2-2 5.5z"/><path d="M13 12l5 5"/>`,
  frame: `<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M3 8.5h18"/><rect x="7" y="11.5" width="10" height="5.5" rx="1"/>`,
  spark: `<path d="M11 3.5l1.7 4.8 4.8 1.7-4.8 1.7L11 16.5l-1.7-4.8L4.5 10l4.8-1.7z"/><path d="M18 14.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z"/>`,
  code: `<path d="M8 7l-5 5 5 5"/><path d="M16 7l5 5-5 5"/><path d="M13.5 4l-3 16"/>`,
  bell: `<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>`,
  docs: `<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/><path d="M9 12.5h6"/><path d="M9 16h6"/>`,
  terminal: `<rect x="3" y="4.5" width="18" height="15" rx="2.5"/><path d="M7 9.5l3 2.5-3 2.5"/><path d="M12.5 15h4.5"/>`,
  phone: `<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>`,
  store: `<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9h16v1.5a2.7 2.7 0 0 1-5.3 0 2.7 2.7 0 0 1-5.4 0 2.7 2.7 0 0 1-5.3 0z"/><path d="M5.5 13v7h13v-7"/><path d="M10 20v-4h4v4"/>`,
} as const;

export type IconName = keyof typeof ICONS;

const SVG_NS = "http://www.w3.org/2000/svg";

export function icon(name: IconName, className = "icon"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.innerHTML = ICONS[name];
  return svg;
}

export function setIcon(host: HTMLElement, name: IconName): void {
  host.dataset["icon"] = name;
  host.querySelector(":scope > svg.icon")?.remove();
  host.prepend(icon(name));
}

/* Coin and network marks: Critorino's own drawings on the same 24-unit grid and stroke as the
   interface icons, so they take the theme colour. They are not the projects' official logos. */

const COINS: Readonly<Record<CoinId | "CARD", string>> = {
  BTC: `<path d="M8 5h5.5a3 3 0 0 1 0 6H8z"/><path d="M8 11h6.5a3.75 3.75 0 0 1 0 7.5H8z"/><path d="M8 5v13.5"/><path d="M10.5 2.75V5M13.5 2.75V5M10.5 18.5v2.75M13.5 18.5v2.75"/>`,
  ETH: `<path d="M12 2.5l6 9.75-6 3.5-6-3.5z"/><path d="M6 14.25l6 7.25 6-7.25-6 3.5z"/><path d="M12 2.5v13.25"/>`,
  BNB: `<path d="M12 8.75L15.25 12 12 15.25 8.75 12z"/><path d="M12 2.75l2.25 2.25L12 7.25 9.75 5z"/><path d="M12 16.75l2.25 2.25L12 21.25 9.75 19z"/><path d="M19 9.75L21.25 12 19 14.25 16.75 12z"/><path d="M5 9.75L7.25 12 5 14.25 2.75 12z"/>`,
  SOL: `<path d="M7.5 5.5h12l-3 3h-12z"/><path d="M4.5 10.5h12l3 3h-12z"/><path d="M7.5 15.5h12l-3 3h-12z"/>`,
  USDC: `<path d="M8.25 4.9a8 8 0 0 0 0 14.2"/><path d="M15.75 4.9a8 8 0 0 1 0 14.2"/><path d="M14.6 9.4c-.4-1-1.4-1.65-2.6-1.65-1.45 0-2.6.8-2.6 2.05s1.15 1.75 2.6 2.1 2.6.85 2.6 2.1-1.15 2.05-2.6 2.05c-1.25 0-2.3-.65-2.7-1.65"/><path d="M12 5.75v2M12 16.25v2"/>`,
  USDT: `<path d="M5.5 5.5h13"/><path d="M12 5.5v14"/><ellipse cx="12" cy="11.75" rx="6.75" ry="2.25"/>`,
  XMR: `<path d="M3.9 15a8.75 8.75 0 1 1 16.2 0"/><path d="M3.9 15h4.35V9.25L12 13l3.75-3.75V15h4.35"/><path d="M6.25 18.6a8.75 8.75 0 0 0 11.5 0"/>`,
  CARD: `<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18"/><path d="M6.5 14.75h4"/>`,
};

const NETWORKS: Readonly<Record<NetworkId, string>> = {
  BITCOIN: COINS.BTC,
  ETHEREUM: COINS.ETH,
  BNB: COINS.BNB,
  SOLANA: COINS.SOL,
  MONERO: COINS.XMR,
  BASE: `<circle cx="12" cy="12" r="8.75"/><path d="M3.25 12h9.5"/>`,
  ARBITRUM: `<path d="M12 2.75l8 4.6v9.3l-8 4.6-8-4.6v-9.3z"/><path d="M8.5 16.25L12 8l3.5 8.25"/><path d="M9.75 13.25h4.5"/>`,
  POLYGON: `<path d="M8.5 6.25l4 2.3v4.6l-4 2.3-4-2.3v-4.6z"/><path d="M12.5 13.15l3 1.75 4-2.3v-4.6l-4-2.3-3 1.75"/>`,
  TRON: `<path d="M3.5 4.75l17 3.5-8.75 12.5z"/><path d="M3.5 4.75l8.75 6.75 8.25-3.25"/><path d="M12.25 11.5l-.5 9.25"/>`,
};

/** Coins that are not accepted for payments and still have a drawing: the one of the network they belong to. */
const OWN_COIN_OF: Readonly<Record<string, NetworkId>> = { TRX: "TRON", POL: "POLYGON", MATIC: "POLYGON" };

/** The drawing for a ticker such as "USDT", "TRX" or "bnb-bsc", or for a network's name. Null when we have none. */
export function markOf(name: string): SVGSVGElement | null {
  const upper = name.toUpperCase().replace(/-BSC$/, "");
  if (upper !== "CARD" && upper in COINS) return coinIcon(upper as CoinId);
  const network = OWN_COIN_OF[upper] ?? upper;
  return network in NETWORKS ? networkIcon(network as NetworkId) : null;
}

function glyph(markup: string, className: string): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", className);
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  svg.innerHTML = markup;
  return svg;
}

export function coinIcon(coin: CoinId | "CARD", className = "coin-icon"): SVGSVGElement {
  return glyph(COINS[coin], className);
}

export function networkIcon(network: NetworkId, className = "coin-icon"): SVGSVGElement {
  return glyph(NETWORKS[network], className);
}

function labelled(mark: SVGSVGElement | null, text: string): HTMLSpanElement {
  const span = document.createElement("span");
  span.className = "coin-label";
  if (mark) span.append(mark);
  span.append(text);
  return span;
}

export function coinLabel(coin: string, text: string = coin): HTMLSpanElement {
  return labelled(markOf(coin), text);
}

export function networkLabel(network: string, text: string): HTMLSpanElement {
  return labelled(network in NETWORKS ? networkIcon(network as NetworkId) : null, text);
}

export function mountIcons(root: ParentNode = document): void {
  root.querySelectorAll<HTMLElement>("[data-icon]").forEach((host) => {
    const name = host.dataset["icon"] as IconName;
    if (name in ICONS) setIcon(host, name);
  });
  root.querySelectorAll<HTMLElement>("[data-coin]").forEach((host) => {
    const coin = host.dataset["coin"] as CoinId;
    if (coin in COINS && !host.querySelector(":scope > svg.coin-icon")) host.prepend(coinIcon(coin));
  });
  root.querySelectorAll<HTMLElement>("[data-network]").forEach((host) => {
    const network = host.dataset["network"] as NetworkId;
    if (network in NETWORKS && !host.querySelector(":scope > svg.coin-icon")) host.prepend(networkIcon(network));
  });
}
