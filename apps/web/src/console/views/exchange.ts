import { rampStatus, type RampStatus } from "@critorino/core/ramp";
import type { Network } from "@critorino/core/networks";
import { HOSTED_SITE } from "@critorino/core/services";
import { swapState, type SwapSession } from "@critorino/core/swap";

import { mountBuy, type BuyForm } from "../../exchange/buy.ts";
import type { OwnWallet } from "../../exchange/own-address.ts";
import { mountSwap, type SwapForm } from "../../exchange/swap.ts";
import type { PickerCoin } from "../../lib/coin-picker.ts";
import { byId } from "../../lib/dom.ts";
import { forget, keep, recall } from "../../lib/store.ts";
import { ctx, isOpenConsole } from "../context.ts";
import { addressesFor } from "../scan.ts";

/** The exchange's names for the networks this wallet watches. Its token contracts were compared with ours on 2026-12-24. */
const NETWORKS: Readonly<Record<string, string>> = {
  btc: "BITCOIN", eth: "ETHEREUM", base: "BASE", arbitrum: "ARBITRUM", matic: "POLYGON", bsc: "BNB", trx: "TRON", sol: "SOLANA", xmr: "MONERO",
};
/** Where versions up to 0.1.1 kept a purchase and a swap that were not finished. */
const OLD_CARD_KEY = "critorino.console.card";
const OLD_SWAP_KEY = "critorino.console.swap";
const TEST_ONLY = "Buying and swapping work with real networks only. This console is on test networks.";
const NOTHING: RampStatus = { buy: false, swap: false, elsewhere: false };

let buy: BuyForm | null = null;
let swap: SwapForm | null = null;
/** What each form was opened with, so that balances that arrive do not start it again. */
const opened = new Map<"buy" | "swap", string>();

function networkOf(coin: PickerCoin): Network | null {
  const id = NETWORKS[coin.network];
  const asset = coin.ticker.toUpperCase().replace(/-BSC$/, "");
  const network = ctx().networks.find((entry) => entry.id === id);
  return network && (network.nativeAssets.includes(asset) || network.tokens[asset]) ? network : null;
}

const addressOf = (coin: PickerCoin, index: number): string | null => {
  if (!isOpenConsole()) return null;
  const network = networkOf(coin);
  const { keys } = ctx().vault.data;
  return (network && keys && addressesFor(keys, network, index, 1)[0]?.address) || null;
};

const wallet: OwnWallet = {
  handles: (coin) => addressOf(coin, 0) !== null,
  address: addressOf,
  note: (coin) => (coin.network === "xmr" ? "To see and send it, open a Monero wallet with the 25 words under Keys." : null),
};

export function bindExchange(): void {
  const old = recall<{ id?: string }>(OLD_CARD_KEY);
  if (old?.id) keep("critorino.buy.pending", old.id);
  forget(OLD_CARD_KEY);
  buy = mountBuy({
    remember: false,
    wallet,
    swapNext: (next) => {
      window.location.hash = "swap";
      void render("swap").then(() => swap?.begin(next));
    },
  });
  swap = mountSwap({ remember: false, wallet });
}

/** A swap begun before the update may still have money on its way, so it stays in sight until the owner puts it away. */
async function showOldSwap(): Promise<void> {
  const place = byId("old-swap");
  const old = recall<SwapSession>(OLD_SWAP_KEY);
  place.hidden = !old?.id;
  if (!old?.id) return;
  const text = document.createElement("p");
  const say = (status: string): void => {
    text.textContent = `A swap from the previous version: ${old.pay} ${old.from.ticker} to ${old.depositAddress}. Reference ${old.id}. ${status}`;
  };
  say("Reading its state...");
  const help = Object.assign(document.createElement("a"), { href: `${HOSTED_SITE}/support`, target: "_blank", rel: "noopener noreferrer", className: "button button-small", textContent: "Get help with it" });
  const away = Object.assign(document.createElement("button"), { type: "button", className: "button button-small button-quiet", textContent: "It is finished" });
  away.addEventListener("click", () => {
    forget(OLD_SWAP_KEY);
    place.hidden = true;
  });
  const actions = document.createElement("div");
  actions.className = "row-actions";
  actions.append(help, away);
  place.replaceChildren(text, actions);
  const { swapApi } = ctx();
  const state = swapApi ? await swapState(swapApi, old.id).catch(() => null) : null;
  say(state ? `State: ${state.status}.` : "Its state could not be read now.");
}

async function render(which: "buy" | "swap"): Promise<void> {
  const form = which === "buy" ? buy : swap;
  const { env, rampApi } = ctx();
  const api = env === "mainnet" ? rampApi : null;
  const key = `${env}|${api}`;
  if (opened.get(which) === key) return form?.refreshOwn();
  opened.set(which, key);
  const status = api ? await rampStatus(api) : NOTHING;
  try {
    await form?.open(api, status, env === "mainnet" ? undefined : TEST_ONLY);
    // Asked again the next time the screen opens: the connection or the service may be back.
    if (api && !status[which]) opened.delete(which);
  } catch {
    opened.delete(which);
  }
}

export const renderBuy = (): void => void render("buy");
export const renderSwap = (): void => {
  void showOldSwap();
  void render("swap");
};
