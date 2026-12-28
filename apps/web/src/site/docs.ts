import { t } from "../lib/page-language.ts";
import { bindCopy } from "../lib/copy.ts";

export function followSections(): void {
  const links = new Map<string, HTMLAnchorElement>();
  document.querySelectorAll<HTMLAnchorElement>(".toc a[href^='#']").forEach((link) => links.set(link.hash.slice(1), link));
  if (!links.size) return;
  const visible = new Set<string>();
  const order = [...links.keys()];
  const mark = (): void => {
    const current = order.find((id) => visible.has(id));
    if (!current) return;
    for (const [id, link] of links) {
      const active = id === current;
      link.classList.toggle("is-active", active);
      if (active) link.setAttribute("aria-current", "location");
      else link.removeAttribute("aria-current");
      if (!active) continue;
      if (matchMedia("(max-width: 63.9375em)").matches) link.scrollIntoView({ block: "nearest", inline: "center" });
      else keepInside(link.closest("ol")!, link);
    }
  };
  const observer = new IntersectionObserver((entries) => {
    for (const entry of entries) {
      const id = entry.target.getAttribute("aria-labelledby");
      if (!id) continue;
      if (entry.isIntersecting) visible.add(id);
      else visible.delete(id);
    }
    mark();
  }, { rootMargin: "-120px 0px -55% 0px" });
  document.querySelectorAll(".doc-section[aria-labelledby]").forEach((section) => observer.observe(section));
}

/** Scrolls only the list, so the page stays where the reader has it. */
function keepInside(list: HTMLElement, link: HTMLElement): void {
  const [frame, box] = [list.getBoundingClientRect(), link.getBoundingClientRect()];
  if (box.top < frame.top) list.scrollTop -= frame.top - box.top;
  else if (box.bottom > frame.bottom) list.scrollTop += box.bottom - frame.bottom;
}

export function copyButtons(): void {
  document.querySelectorAll<HTMLElement>(".code-card, .shelf-steps .copy-row, .check-steps .copy-row").forEach((card) => {
    const [button, code] = [card.querySelector<HTMLButtonElement>(".copy"), card.querySelector<HTMLElement>("code")];
    if (button && code) bindCopy(button, code);
  });
}

/** A table wider than its place can be moved with the keyboard too. */
export function wideTables(): void {
  // A table also gets wider when its font arrives, so the tables are watched and not the window.
  const sizes = new ResizeObserver((entries) => new Set(entries.map(({ target }) => target.closest<HTMLElement>(".table-card"))).forEach((card) => {
    if (card && card.scrollWidth > card.clientWidth + 1) card.tabIndex = 0;
    else card?.removeAttribute("tabindex");
  }));
  for (const card of Array.from(document.querySelectorAll(".table-card"))) for (const part of [card, card.querySelector("table")]) if (part) sizes.observe(part);
}

const PLACES: readonly (readonly [RegExp, string])[] = [
  [/^0x[0-9a-f]{40}$/i, "Base"], [/^T[1-9A-HJ-NP-Za-km-z]{33}$/, "TRON"], [/^(?:bc1[a-z0-9]{20,70}|[13][1-9A-HJ-NP-Za-km-z]{25,34})$/, "Bitcoin"], [/^[1-9A-HJ-NP-Za-km-z]{32,44}$/, "Solana"],
];

function box(label: string, hint: string): { field: HTMLLabelElement; input: HTMLInputElement } {
  const field = document.createElement("label");
  field.className = "field";
  const [title, note, input] = [document.createElement("span"), document.createElement("span"), document.createElement("input")];
  title.className = "label";
  title.textContent = label;
  note.className = "hint";
  note.textContent = hint;
  Object.assign(input, { autocomplete: "off", spellcheck: false, maxLength: 90 });
  field.append(title, input, note);
  return { field, input };
}

/** Fills a prompt with the reader's own address and name, so what they copy works as it is. */
export function promptMaker(): void {
  document.querySelectorAll<HTMLElement>(".code-card").forEach((card) => {
    const code = card.querySelector("code");
    const text = code?.textContent ?? "";
    if (!code || !text.includes("0xYourAddress") || card.querySelector("figcaption span:nth-of-type(2)")?.textContent !== "prompt") return;
    const address = box(t("Your wallet address"), t("Bitcoin, 0x..., TRON or Solana. It stays on this page."));
    const name = box(t("Name customers see"), t("Your shop or app."));
    const fill = (): void => {
      const typed = address.input.value.trim();
      const place = PLACES.find(([pattern]) => pattern.test(typed))?.[1];
      address.input.setAttribute("aria-invalid", String(typed !== "" && !place));
      code.textContent = text.replace("0xYourAddress", place ? typed : "0xYourAddress").replace(/\bBase\b/, place ?? "Base").replace(/"M[iy] [Aa]pp"/, name.input.value.trim() ? JSON.stringify(name.input.value.trim()) : "$&");
    };
    for (const { input } of [address, name]) input.addEventListener("input", fill);
    const holder = document.createElement("div");
    holder.className = "prompt-maker";
    holder.append(address.field, name.field);
    card.before(holder);
  });
}
