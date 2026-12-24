import { copyButton } from "../lib/copy.ts";
import { ApiFailure } from "../lib/hosted-api.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { explain, t } from "../lib/page-language.ts";

type Child = Node | string | null | undefined | false;
type Props = Partial<{ class: string; id: string; type: string; value: string; placeholder: string; href: string; target: string; rel: string; name: string; maxLength: number; rows: number; min: string; max: string; accept: string; alt: string; src: string; hidden: boolean; disabled: boolean; checked: boolean; required: boolean; inputMode: string; autocomplete: string; spellcheck: boolean; open: boolean; icon: IconName; role: string; label: string; live: string; on: Record<string, (event: Event) => void> }>;

/** One element with what goes inside it. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value === undefined) continue;
    if (name === "class") node.className = value as string;
    else if (name === "on") for (const [event, run] of Object.entries(value as Record<string, (event: Event) => void>)) node.addEventListener(event, run);
    else if (name === "icon") node.append(icon(value as IconName));
    else if (name === "role") node.setAttribute("role", value as string);
    else if (name === "label") node.setAttribute("aria-label", value as string);
    else if (name === "live") node.setAttribute("aria-live", value as string);
    else Object.assign(node, { [name]: value });
  }
  node.append(...children.filter((child): child is Node | string => child !== null && child !== undefined && child !== false));
  return node;
}

export const button = (text: string, run: () => void, look = "", glyph?: IconName): HTMLButtonElement =>
  h("button", { type: "button", class: `button ${look}`.trim(), ...(glyph ? { icon: glyph } : {}), on: { click: run } }, text);

export function field(label: string, control: HTMLElement, hint?: string): HTMLLabelElement {
  return h("label", { class: "field" }, h("span", { class: "label" }, label), control, hint ? h("span", { class: "hint" }, hint) : null);
}

export interface Choice<T extends string> {
  root: HTMLFieldSetElement;
  value: () => T;
}

let groups = 0;

export function choice<T extends string>(label: string, options: readonly (readonly [T, string])[], chosen: T, onChange: (value: T) => void = () => {}): Choice<T> {
  const name = `choice-${(groups += 1)}`;
  const inputs = options.map(([value]) => h("input", { type: "radio", name, value, checked: value === chosen, on: { change: () => onChange(value) } }));
  const root = h("fieldset", { class: "choice-group" }, h("legend", { class: "label" }, label), h("div", { class: "topic-pills" }, ...options.map(([, text], index) => h("label", { class: "topic-pill" }, inputs[index]!, h("span", {}, text)))));
  return { root, value: () => inputs.find((input) => input.checked)!.value as T };
}

export const copyIcon = (value: string): HTMLButtonElement => copyButton(value, t("Copy"), { done: t("Copied."), failed: t("Select the text and copy it.") });
export const copyRow = (value: string): HTMLDivElement => h("div", { class: "copy-row" }, h("code", {}, value), copyIcon(value));

export const problem = (): HTMLParagraphElement => h("p", { class: "field-error", role: "alert" });

const KNOWN: Record<string, string> = {
  offline: t("The service did not answer. Check your connection and try again."),
  missing_key: t("That password does not open a shop. Check that you copied all of it."),
  invalid_key: t("That password does not open a shop. Check that you copied all of it."),
  rate_limited: t("Too many tries. Wait a minute."),
  webhook_exists: t("That address already gets notices."),
  webhook_limit: t("Five addresses is the most a shop can have. Remove one first."),
  domain_unavailable: t("Your own web address is not available on this service yet."),
  domain_taken: t("Another shop already uses that address."),
  license_required: t("This comes with a license."),
  license_unavailable: t("Licenses are not on sale yet."),
  license_busy: t("No payment can be started right now. Nothing was charged. Try again in a few minutes."),
  shop_halted: t("Support switched off the pages of this shop. Write to them to have them back."),
  telegram_unavailable: t("Telegram notices are not available on this service yet."),
  card_unavailable: t("Card payments are not available right now."),
  key_exists: t("That key is already connected."),
  key_in_use: t("Payments are still waiting on that key. Remove it when they end."),
};

/** An error from a form can be thrown with the words to show. */
export class Say extends Error {}

export function reason(error: unknown): string {
  if (error instanceof Say) return error.message;
  if (error instanceof ApiFailure) return KNOWN[error.code] ?? explain(new Error(error.full));
  console.error(error);
  return t("Something went wrong. Try again.");
}

/** Runs what a button does, once at a time, and says what went wrong next to it. */
export async function work(trigger: HTMLButtonElement, note: HTMLElement, run: () => Promise<void>): Promise<void> {
  note.textContent = "";
  trigger.disabled = true;
  try {
    await run();
  } catch (error) {
    note.textContent = reason(error);
  } finally {
    trigger.disabled = false;
  }
}

/** A form that sends itself with `run`, and says what went wrong under its button. `beside` goes next to the button. */
export function form(submit: string, run: () => Promise<void>, ...children: Child[]): HTMLFormElement & { beside: (extra: HTMLElement) => HTMLFormElement } {
  const send = h("button", { type: "submit", class: "button button-primary" }, submit);
  const note = problem();
  const actions = h("div", { class: "shop-actions" }, send);
  const node = h("form", { class: "shop-form", on: { submit: (event) => { event.preventDefault(); void work(send, note, run); } } }, ...children, actions, note);
  return Object.assign(node, { beside: (extra: HTMLElement) => { actions.append(extra); return node; } });
}

export const tag = (text: string, look = ""): HTMLSpanElement => h("span", { class: `tag ${look}`.trim() }, text);

export const panel = (title: string, ...children: Child[]): HTMLElement => h("section", { class: "shop-panel glass ticket" }, h("h3", {}, title), ...children);

/** Asks before something that cannot be undone. */
export function confirmed(question: string, detail: string, yes: string, no = t("Keep it")): Promise<boolean> {
  return new Promise((done) => {
    const close = (answer: boolean): void => { dialog.close(); dialog.remove(); done(answer); };
    const dialog = h("dialog", { class: "shop-dialog glass ticket", on: { cancel: () => close(false) } },
      h("h3", {}, question), h("p", {}, detail),
      h("div", { class: "shop-actions" }, button(yes, () => close(true), "button-danger"), button(no, () => close(false))));
    document.body.append(dialog);
    dialog.showModal();
  });
}
