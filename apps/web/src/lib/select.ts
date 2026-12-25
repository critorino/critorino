import { coinMark, createCoinPicker, type PickerCoin } from "./coin-picker.ts";
import { markOf } from "./icons.ts";

const SHORT = 9;

/** A coin or a network is recognised by the option's value: "USDT", "TRON", "TRON:USDT", "xmr:xmr". */
function drawing(value: string): HTMLElement | null {
  const [name = "", asset] = value.split(":");
  if (value === "USD") return coinMark(value, "$");
  if (asset) return coinMark(name === name.toUpperCase() ? asset : name);
  return markOf(name) ? coinMark(name) : null;
}

/**
 * Shows a select as our own picker. The select stays underneath and keeps the value, so the code that fills and reads it does not
 * change. An option may carry data-title, data-detail (a second line) and data-note (at the right).
 */
function dress(select: HTMLSelectElement, say?: (text: string) => string): void {
  const host = document.createElement("div");
  host.id = `${select.id || "select"}-picker`;
  const option = (item: PickerCoin): HTMLOptionElement | undefined => select.options[Number(item.id)];
  const picker = createCoinPicker(host, {
    label: select.getAttribute("aria-label") ?? select.closest(".field")?.querySelector(".label")?.textContent ?? "",
    ...(say ? { say } : {}),
    popular: [],
    title: (item) => item.ticker,
    detail: (item) => item.name,
    tag: (item) => option(item)?.dataset["note"] ?? null,
    mark: (item) => drawing(option(item)?.value ?? ""),
    plain: () => select.options.length < SHORT,
    onChange: (item) => {
      select.selectedIndex = Number(item?.id ?? -1);
      select.dispatchEvent(new Event("input", { bubbles: true }));
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
  });
  const paint = (): void => {
    picker.setCoins(Array.from(select.options, (entry, index) => ({ id: String(index), ticker: entry.dataset["title"] ?? entry.text, name: entry.dataset["detail"] ?? "", network: "", memo: false })));
    picker.set(select.selectedIndex < 0 ? null : String(select.selectedIndex));
    picker.setDisabled(select.disabled);
  };
  host.classList.add("picker-field");
  select.classList.add("is-dressed");
  select.tabIndex = -1;
  select.setAttribute("aria-hidden", "true");
  select.after(host);
  // Inside a label every click would also press the select.
  host.addEventListener("click", (event) => event.preventDefault());
  select.addEventListener("focus", () => picker.focus());
  select.addEventListener("change", paint);
  // Code sets the options first and the value right after. This runs when both are done.
  new MutationObserver(paint).observe(select, { childList: true, attributes: true, attributeFilter: ["disabled"], subtree: true });
  paint();
  repaint.set(select, paint);
}

const repaint = new WeakMap<HTMLSelectElement, () => void>();

/** For a value that code changed by itself, without touching the options. */
export function showSelected(root: ParentNode = document): void {
  root.querySelectorAll<HTMLSelectElement>("select.is-dressed").forEach((select) => repaint.get(select)?.());
}

export function dressSelects(root: ParentNode = document, say?: (text: string) => string): void {
  root.querySelectorAll<HTMLSelectElement>("select:not(.is-dressed)").forEach((select) => dress(select, say));
}
