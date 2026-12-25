import type { PickerCoin } from "../lib/coin-picker.ts";
import { networkName } from "@critorino/core/network-names";

/** The wallet behind the form, when there is one. */
export interface OwnWallet {
  /** False for coins this wallet would receive and then neither show nor send. */
  handles(coin: PickerCoin): boolean;
  address(coin: PickerCoin, index: number): string | null;
  /** What the owner must know before that coin arrives. */
  note(coin: PickerCoin): string | null;
}

export interface OwnAddress {
  /** Another coin, another wallet or another number. What the person typed is never replaced. */
  offer(coin: PickerCoin | null): void;
}

/** Fills an address field with one of the wallet's own, under a line that says which. */
export function ownAddress(field: HTMLInputElement, wallet: OwnWallet, changed: () => void): OwnAddress {
  const line = document.createElement("div");
  line.className = "own-address";
  const number = document.createElement("input");
  number.inputMode = "numeric";
  number.autocomplete = "off";
  number.value = "0";
  number.setAttribute("aria-label", "Which of your addresses");
  const text = document.createElement("span");
  const more = document.createElement("span");
  const back = document.createElement("button");
  back.type = "button";
  back.className = "button button-small button-quiet";
  back.textContent = "Use my address";
  line.append(text, number, back, more);
  field.closest(".field")?.after(line);

  let coin: PickerCoin | null = null;
  let offered = "";
  const wanted = (): string => {
    const index = Number(number.value.trim() || "0");
    return coin && wallet.handles(coin) && Number.isSafeInteger(index) && index >= 0 ? wallet.address(coin, index) ?? "" : "";
  };
  const paint = (): void => {
    const own = coin !== null && wallet.handles(coin);
    const mine = own && field.value.trim() === offered && offered !== "";
    line.hidden = !coin;
    number.hidden = !own || (!mine && field.value.trim() !== "");
    back.hidden = !own || mine || !wanted();
    text.textContent = !coin ? "" : !own
      ? `This wallet cannot show or send ${coin.ticker.toUpperCase()} on ${networkName(coin.network)}. Paste an address from a wallet that can.`
      : mine ? "Your own address, number" : field.value.trim() ? "Not one that this wallet filled in." : "No address with number";
    more.textContent = (coin && own && mine && wallet.note(coin)) || "";
  };
  const fill = (): void => {
    if (field.value.trim() === "" || field.value.trim() === offered) field.value = wanted();
    offered = wanted();
    paint();
  };
  number.addEventListener("input", () => { fill(); changed(); });
  back.addEventListener("click", () => { field.value = ""; fill(); changed(); });
  field.addEventListener("input", paint);
  return { offer: (next) => { coin = next; fill(); } };
}
