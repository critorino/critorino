import { formatAtomic, plainAmount, toAtomic } from "@critorino/core/amounts";
import { currencyDecimals, isImageUrl, type LineItem } from "@critorino/core/paylink";
import { formatMoney, type Currency } from "@critorino/core/summary";

import { icon } from "./icons.ts";
import { moneyLocale, t } from "./page-language.ts";

export interface OrderDetails {
  title: string | null;
  note: string | null;
  imageUrl: string | null;
  items: LineItem[];
  shipping: string | null;
  tax: string | null;
  discount: string | null;
}

export interface DetailsForm {
  read(): OrderDetails;
  reset(): void;
  refresh(): void;
}

interface Options {
  currency: () => Currency;
  amountInput: HTMLInputElement;
  onChange?: () => void;
}

const MAX_ITEMS = 25;
let sequence = 0;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function field(labelText: string, control: HTMLElement, hint = ""): HTMLLabelElement {
  const label = element("label", "field");
  label.append(element("span", "label", labelText), control);
  if (hint) label.append(element("span", "hint", hint));
  return label;
}

function input(attributes: Record<string, string>): HTMLInputElement {
  const node = element("input");
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  return node;
}

function atomicOrNull(typed: string, decimals: number): bigint | null {
  const value = plainAmount(typed);
  if (!value) return 0n;
  try {
    const atomic = toAtomic(value, decimals);
    return atomic < 0n ? null : atomic;
  } catch {
    return null;
  }
}

export function mountDetails(host: HTMLElement, options: Options): DetailsForm {
  const id = `details-${(sequence += 1)}`;
  const title = input({ maxlength: "120", autocomplete: "off", id: `${id}-title` });
  const note = element("textarea");
  note.maxLength = 500;
  note.rows = 3;
  const image = input({ type: "url", inputmode: "url", autocomplete: "off", spellcheck: "false", placeholder: "https://" });
  const preview = element("img", "image-preview");
  preview.alt = "";
  preview.referrerPolicy = "no-referrer";
  preview.decoding = "async";
  preview.hidden = true;
  const imageError = element("span", "hint field-error-inline");

  const rows = element("div", "items-rows");
  const addItem = element("button", "button button-small", t("Add item"));
  addItem.type = "button";
  addItem.prepend(icon("plus"));
  const shipping = input({ inputmode: "decimal", autocomplete: "off" });
  const tax = input({ inputmode: "decimal", autocomplete: "off" });
  const discount = input({ inputmode: "decimal", autocomplete: "off" });
  const extras = element("div", "row items-extras");
  extras.append(field(t("Shipping"), shipping), field(t("Tax"), tax), field(t("Discount"), discount));
  const totalLine = element("div", "items-total");
  const totalText = element("span", "figure");
  const useTotal = element("button", "button button-small", t("Use as amount"));
  useTotal.type = "button";
  totalLine.append(element("span", "label", t("Items total")), totalText, useTotal);

  const itemsBlock = element("div", "items-editor stack");
  itemsBlock.append(rows, addItem, extras, totalLine);

  const imageRow = element("div", "image-row");
  imageRow.append(field(t("Product image link"), image, t("Optional. An https link to an image you host. It loads in your customer's browser.")), preview);

  host.replaceChildren(
    field(t("Title"), title, t("Optional. What the payment is for, shown under your name.")),
    imageRow,
    imageError,
    element("p", "label items-heading", t("Order summary")),
    itemsBlock,
    field(t("Note to the customer"), note, t("Optional. Up to 500 characters.")),
  );

  const changed = (): void => {
    refresh();
    options.onChange?.();
  };

  function itemRow(item: Partial<LineItem> = {}): HTMLDivElement {
    const row = element("div", "item-row");
    const name = input({ maxlength: "80", autocomplete: "off", "aria-label": t("Item name"), placeholder: t("Item") });
    name.value = item.name ?? "";
    const quantity = input({ type: "number", min: "1", step: "1", inputmode: "numeric", "aria-label": t("Quantity") });
    quantity.value = String(item.quantity ?? 1);
    const unit = input({ inputmode: "decimal", autocomplete: "off", "aria-label": t("Unit price"), placeholder: t("Price") });
    unit.value = item.unit ?? "";
    const remove = element("button", "button button-icon button-quiet");
    remove.type = "button";
    remove.setAttribute("aria-label", t("Remove item"));
    remove.append(icon("close"));
    remove.addEventListener("click", () => {
      row.remove();
      changed();
    });
    for (const control of [name, quantity, unit]) control.addEventListener("input", changed);
    row.append(name, quantity, unit, remove);
    return row;
  }

  function readItems(): LineItem[] {
    return Array.from(rows.querySelectorAll<HTMLDivElement>(".item-row")).flatMap((row) => {
      const [name, quantity, unit] = Array.from(row.querySelectorAll("input"));
      if (!name || !quantity || !unit) return [];
      if (!name.value.trim() && !unit.value.trim()) return [];
      return [{ name: name.value.trim(), quantity: Number(quantity.value || "1"), unit: plainAmount(unit.value) }];
    });
  }

  function computedTotal(): string | null {
    const currency = options.currency();
    const decimals = currencyDecimals(currency);
    const items = readItems();
    if (!items.length) return null;
    let total = 0n;
    for (const item of items) {
      const unit = atomicOrNull(item.unit, decimals);
      if (unit === null || !Number.isSafeInteger(item.quantity) || item.quantity < 1) return null;
      total += BigInt(item.quantity) * unit;
    }
    const ship = atomicOrNull(shipping.value, decimals);
    const levy = atomicOrNull(tax.value, decimals);
    const off = atomicOrNull(discount.value, decimals);
    if (ship === null || levy === null || off === null) return null;
    total += ship + levy - off;
    return total > 0n ? formatAtomic(total, decimals) : null;
  }

  function refresh(): void {
    const currency = options.currency();
    addItem.disabled = rows.children.length >= MAX_ITEMS;
    const hasItems = readItems().length > 0;
    extras.hidden = !hasItems;
    totalLine.hidden = !hasItems;
    const total = computedTotal();
    totalText.textContent = total ? formatMoney(total, currency, moneyLocale) : t("Check the prices");
    const matches = total !== null && options.amountInput.value.trim() !== ""
      && atomicOrNull(options.amountInput.value, currencyDecimals(currency)) === toAtomic(total, currencyDecimals(currency));
    useTotal.hidden = total === null || matches;
    totalLine.classList.toggle("is-matched", matches);
  }

  addItem.addEventListener("click", () => {
    rows.append(itemRow());
    rows.lastElementChild?.querySelector("input")?.focus();
    changed();
  });
  useTotal.addEventListener("click", () => {
    const total = computedTotal();
    if (!total) return;
    options.amountInput.value = amountText(total, options.currency());
    options.amountInput.dispatchEvent(new Event("input", { bubbles: true }));
    changed();
  });
  for (const control of [shipping, tax, discount, title, note]) control.addEventListener("input", changed);
  options.amountInput.addEventListener("input", refresh);
  image.addEventListener("change", () => {
    const value = image.value.trim();
    imageError.textContent = value && !isImageUrl(value) ? t("Use an https link to an image.") : "";
    preview.hidden = true;
    if (value && isImageUrl(value)) {
      preview.onload = () => { preview.hidden = false; };
      preview.onerror = () => {
        preview.hidden = true;
        imageError.textContent = t("That link did not load as an image here. Check it opens on its own.");
      };
      preview.src = value;
    }
    options.onChange?.();
  });

  const optional = (control: HTMLInputElement | HTMLTextAreaElement): string | null => control.value.trim() || null;
  const extra = (control: HTMLInputElement, items: LineItem[]): string | null => (items.length && plainAmount(control.value)) || null;
  return {
    read: () => {
      const items = readItems();
      return {
        title: optional(title),
        note: optional(note),
        imageUrl: optional(image),
        items,
        shipping: extra(shipping, items),
        tax: extra(tax, items),
        discount: extra(discount, items),
      };
    },
    reset: () => {
      for (const control of [title, note, image, shipping, tax, discount]) control.value = "";
      rows.replaceChildren();
      preview.hidden = true;
      preview.removeAttribute("src");
      imageError.textContent = "";
      refresh();
    },
    refresh,
  };
}

function amountText(total: string, currency: Currency): string {
  if (currency !== "USD") return total;
  const [whole = "0", fraction = ""] = total.split(".");
  return `${whole}.${fraction.padEnd(2, "0")}`;
}

