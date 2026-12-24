import { toast } from "../lib/dom.ts";
import { f, t } from "../lib/page-language.ts";
import type { Desk } from "./desk.ts";
import { button, confirmed, copyRow, field, form, h, panel, problem, Say, tag, work } from "./ui.ts";

interface Webhook {
  id: string;
  main: boolean;
  name: string | null;
  url: string;
  events: string[] | null;
  waiting: number;
  lastError: string | null;
}

/** What a person would call the groups, and the events behind each. */
const GROUPS: readonly (readonly [string, readonly string[]])[] = [
  [t("A payment arrived"), ["payment.paid", "payment.overpaid", "payment.late"]],
  [t("A payment needs a look"), ["payment.underpaid", "payment.expired", "payment.cancelled"]],
  [t("A customer got or lost access"), ["access.*"]],
  [t("Swaps and card purchases"), ["swap.*", "purchase.*"]],
];

const heard = (events: string[] | null): string => (events ? GROUPS.filter(([, kinds]) => kinds.some((kind) => events.includes(kind))).map(([name]) => name).join(", ") || events.join(", ") : t("Everything"));

export async function noticesView(desk: Desk, holder: HTMLElement): Promise<void> {
  const draw = (): Promise<void> => noticesView(desk, holder);
  const { data } = await desk.ask<{ data: Webhook[] }>("webhooks");
  const note = problem();
  const secret = h("div", { class: "notice", hidden: true });
  const row = (hook: Webhook): HTMLElement => {
    const test = button(t("Test it"), () => void work(test, note, async () => {
      const { delivered, error } = await desk.ask<{ delivered: boolean; error: string | null }>(`webhooks/${hook.id}/test`, { method: "POST", body: {} });
      if (!delivered) throw new Say(f("It did not answer as expected: {error}.", { error: error ?? "" }));
      toast(t("It arrived."));
    }), "button-small");
    const remove = button(t("Remove"), () => void (async () => {
      if (!(await confirmed(t("Stop sending notices there?"), hook.url, t("Stop sending")))) return;
      await work(remove, note, async () => { await desk.ask(`webhooks/${hook.id}`, { method: "DELETE" }); await draw(); });
    })(), "button-small button-quiet");
    return h("li", {}, h("strong", {}, hook.name ?? (hook.main ? t("Main address") : t("Address"))), h("span", { class: "hint shop-long" }, `${hook.url}. ${heard(hook.events)}.`), hook.lastError ? tag(t("Not answering"), "tag-danger") : tag(t("Working"), "tag-paid"), h("span", { class: "shop-actions" }, test, remove));
  };

  const telegram = button(t("Get them on Telegram"), () => void work(telegram, telegramNote, async () => {
    const { url } = await desk.ask<{ url: string }>("telegram", { method: "POST", body: {} });
    opened.replaceChildren(h("a", { class: "button button-accent button-go", href: url, target: "_blank", rel: "noopener" }, t("Open Telegram")), h("p", { class: "hint" }, t("This link works once, for 10 minutes. Whoever opens it sees this shop's payments.")));
  }), "button-primary", "bell");
  const telegramNote = problem();
  const opened = h("div", { class: "shop-actions" });

  const url = h("input", { type: "url", placeholder: "https://", autocomplete: "off", spellcheck: false });
  const name = h("input", { maxLength: 60, autocomplete: "off", placeholder: t("Warehouse, accounting...") });
  const boxes = GROUPS.map(([label, kinds]) => {
    const input = h("input", { type: "checkbox", checked: true });
    return { kinds, input, root: h("label", { class: "topic-pill" }, input, h("span", {}, label)) };
  });

  holder.replaceChildren(
    panel(t("On your phone"), h("p", { class: "hint" }, t("Our Telegram bot writes to you when a payment arrives, comes in short or late, and when a customer's time is about to end.")), h("div", { class: "shop-actions" }, telegram), telegramNote, opened),
    panel(t("On your own server"), h("p", { class: "hint" }, t("For apps with a server, or tools such as Zapier and Make. Each address can hear about different things: one for orders, another for accounting. Up to five.")),
      data.length ? h("ul", { class: "shop-rows" }, ...data.map(row)) : null, note, secret,
      form(t("Add the address"), async () => {
        if (!/^https:\/\/\S+\.\S+$/.test(url.value.trim())) throw new Say(t("Write a full address that starts with https://."));
        const events = boxes.filter((box) => box.input.checked).flatMap((box) => box.kinds);
        if (!events.length) throw new Say(t("Pick at least one thing to be told about."));
        const made = await desk.ask<{ secret: string }>("webhooks", { method: "POST", body: { url: url.value.trim(), ...(name.value.trim() ? { name: name.value.trim() } : {}), ...(boxes.every((box) => box.input.checked) ? {} : { events }) } });
        await draw();
        const shown = holder.querySelector<HTMLElement>(".notice[hidden]")!;
        shown.hidden = false;
        shown.append(h("strong", {}, t("Save this secret. It is shown once.")), h("span", {}, t("Your server uses it to be sure a notice comes from us.")), copyRow(made.secret));
      }, h("div", { class: "shop-pair" }, field(t("Address"), url), field(t("Name (optional)"), name)),
      h("fieldset", { class: "choice-group" }, h("legend", { class: "label" }, t("Tell it when")), h("div", { class: "topic-pills" }, ...boxes.map((box) => box.root))))),
  );
}
