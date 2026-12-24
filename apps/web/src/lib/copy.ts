import { copyText, toast } from "./dom.ts";
import { setIcon } from "./icons.ts";

const TICK_MS = 1600;

export interface CopyWords {
  done: string;
  failed: string;
}

const WORDS: CopyWords = { done: "Copied.", failed: "Copying failed. Select the text instead." };

/** The one copy button: an icon beside what it copies, and a tick once it is copied. It copies a part of the page as it reads at that moment, or what a function gives. */
export function bindCopy(button: HTMLButtonElement, from: HTMLElement | (() => string), words = WORDS): void {
  let back = 0;
  setIcon(button, "copy");
  button.addEventListener("click", async () => {
    const copied = await copyText((typeof from === "function" ? from() : from.textContent ?? "").trim());
    if (document.getElementById("toast")) toast(copied ? words.done : words.failed);
    if (!copied) {
      if (typeof from !== "function") getSelection()?.selectAllChildren(from);
      return;
    }
    setIcon(button, "check");
    button.classList.add("is-copied");
    window.clearTimeout(back);
    back = window.setTimeout(() => {
      setIcon(button, "copy");
      button.classList.remove("is-copied");
    }, TICK_MS);
  });
}

export function copyButton(text: string, label: string, words = WORDS): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "copy";
  button.setAttribute("aria-label", label);
  bindCopy(button, () => text, words);
  return button;
}
