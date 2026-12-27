import { plainAmount } from "@critorino/core/amounts";

import "./native.ts";

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (!found) throw new Error(`Missing element #${id}`);
  return found as T;
}

/** What an amount field says, in the one form every page reads. */
export const typedAmount = (id: string): string => plainAmount(byId<HTMLInputElement>(id).value);

let toastTimer: number | undefined;

export function toast(message: string): void {
  const holder = byId("toast");
  holder.textContent = message;
  holder.classList.add("is-visible");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => holder.classList.remove("is-visible"), 3600);
}

/** Says what is wrong where the person can see it. On phones the button is in a bar of its own, far from the message. */
export function complain(place: HTMLElement, message: string): void {
  place.textContent = message;
  if (message) glideTo(place);
}

/** Brings a part of the page into view, without the glide for people who asked their device for less motion. */
export function glideTo(part: Element, block: "start" | "nearest" = "nearest"): void {
  part.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block });
}

export async function copyText(text: string): Promise<boolean> {
  if (window.CritorinoNative) {
    window.CritorinoNative.copy(text);
    return true;
  }
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function download(content: BlobPart, filename: string, type: string): void {
  const blob = new Blob([content], { type });
  if (window.CritorinoNative) {
    const reader = new FileReader();
    reader.onload = () => window.CritorinoNative?.save(filename, type, String(reader.result).split(",")[1] ?? "");
    reader.readAsDataURL(blob);
    return;
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function closeMenus(except?: Element): void {
  document.querySelectorAll<HTMLDetailsElement>("details.menu[open]").forEach((menu) => {
    if (menu !== except) menu.open = false;
  });
}

export function bindMenus(): void {
  document.addEventListener("click", (event) => {
    const inside = (event.target as Element | null)?.closest("details.menu") ?? undefined;
    closeMenus(inside);
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeMenus();
  });
}

/** Buy and Swap show their form while the list of coins arrives. What was typed meanwhile stays. */
export function formReady(name: "buy" | "swap"): void {
  byId(`${name}-grid`).removeAttribute("aria-busy");
  for (const id of [`${name}-submit`, `${name}-bar-submit`]) byId<HTMLButtonElement>(id).disabled = false;
}

export function framed(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

/** Secret words in order, with their numbers. */
export function showWords(holder: HTMLElement, words: readonly string[]): void {
  holder.replaceChildren(...words.map((word, position) => {
    const item = document.createElement("span");
    item.className = "phrase-word";
    const number = document.createElement("small");
    number.textContent = String(position + 1);
    item.append(number, ` ${word}`);
    return item;
  }));
}
