import { formatMoney, type Currency } from "@critorino/core/summary";

import { copyText, download, toast } from "../lib/dom.ts";
import { paymentsFile } from "../lib/hosted-api.ts";
import { f, moneyLocale, pageLocale, t } from "../lib/page-language.ts";
import { el, renderTable, type Cell } from "../lib/table.ts";
import type { Desk, Kind, Payment } from "./desk.ts";
import { button, confirmed, field, form, h, panel, problem, Say, tag, work } from "./ui.ts";

interface Access {
  id: string;
  product: { id: string; name: string; kind: Kind };
  customer: string | null;
  paid: boolean;
  until: string | null;
  credits: number | null;
  revoked: boolean;
}

const day = (iso: string): string => new Intl.DateTimeFormat(pageLocale, { dateStyle: "medium" }).format(new Date(iso));
const moment = (iso: string): string => new Intl.DateTimeFormat(pageLocale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

function table(head: readonly string[], rows: readonly Cell[][], empty: string): HTMLElement {
  const node = el("table", "table");
  renderTable(node, head, rows, empty);
  return h("div", { class: "table-wrap" }, node);
}

const has = (row: Access): string => {
  if (row.credits !== null) return f("{count} credits left", { count: new Intl.NumberFormat(pageLocale).format(row.credits) });
  if (row.until) return row.paid ? f("until {date}", { date: day(row.until) }) : f("ended on {date}", { date: day(row.until) });
  return t("for good");
};

export async function customersView(desk: Desk, holder: HTMLElement): Promise<void> {
  const draw = (): Promise<void> => customersView(desk, holder);
  const { data, next } = await desk.ask<{ data: Access[]; next: string | null }>("access");
  const note = problem();
  const change = (row: Access, body: object, done: string): HTMLButtonElement => {
    const act = button(row.revoked ? t("Open again") : t("Close"), () => void (async () => {
      if (!row.revoked && !(await confirmed(t("Close this customer's access?"), t("They stop having it at once. Their money is not sent back: if you owe a refund, send it from your wallet."), t("Close it")))) return;
      await work(act, note, async () => {
        await desk.ask(`access/${row.id}`, { method: "PATCH", body });
        toast(done);
        await draw();
      });
    })(), "button-small");
    return act;
  };
  const customer = h("input", { maxLength: 200, autocomplete: "off", placeholder: t("Email, name or user number") });
  const product = h("select", {}, ...desk.products.map((entry) => h("option", { value: entry.id }, entry.name)));
  const until = h("input", { type: "date" });
  const credits = h("input", { inputMode: "numeric", autocomplete: "off", placeholder: "100" });
  const untilField = field(t("Until"), until);
  const creditsField = field(t("Credits"), credits);
  const picked = (): Kind => desk.products.find((entry) => entry.id === product.value)?.kind ?? "once";
  const fit = (): void => { untilField.hidden = picked() !== "subscription"; creditsField.hidden = picked() !== "credits"; };
  product.addEventListener("change", fit);
  fit();
  const free = desk.live && !desk.license.active ? f("{serving} of {free} customers with subscriptions or credits that need no license.", desk.license.customers) : null;

  holder.replaceChildren(
    ...(free ? [h("p", { class: "hint" }, free)] : []),
    table([t("Customer"), t("Product"), t("Has it"), t("State"), ""], data.map((row) => [
      row.customer ?? { text: t("Someone with a pass"), className: "hint" }, row.product.name, has(row), tag(row.revoked ? t("Closed") : row.paid ? t("Active") : t("Finished"), row.paid ? "tag-paid" : ""),
      change(row, { revoked: !row.revoked }, row.revoked ? t("Open again.") : t("Closed.")),
    ]), t("Nobody has bought anything yet.")),
    ...(next ? [h("p", { class: "hint" }, t("These are the latest 100."))] : []), note,
    ...(desk.products.length ? [panel(t("Give access without a payment"), h("p", { class: "hint" }, t("For a present, or for somebody who paid you another way.")), form(t("Give access"), async () => {
      if (!customer.value.trim()) throw new Say(t("Write who it is for."));
      if (picked() === "subscription" && !until.value) throw new Say(t("Pick the day it ends."));
      if (picked() === "credits" && !/^\d{1,9}$/.test(credits.value.trim())) throw new Say(t("Write how many credits they get."));
      const { pass } = await desk.ask<{ pass: string }>("access", { method: "POST", body: {
        product: product.value, customer: customer.value.trim(), ...(picked() === "subscription" ? { until: `${until.value}T23:59:59Z` } : {}), ...(picked() === "credits" ? { credits: Number(credits.value) } : {}),
      } });
      await draw();
      const copied = await copyText(pass);
      toast(copied ? t("Done. Their pass is copied: send it to them.") : t("Done."));
    }, h("div", { class: "shop-pair" }, field(t("Who is it for?"), customer), field(t("Product"), product), untilField, creditsField)))] : []),
  );
}

const STATES: Record<string, [string, string]> = {
  pending: [t("Waiting"), "tag-live"], detected: [t("Arriving"), "tag-live"], paid: [t("Paid"), "tag-paid"], overpaid: [t("Paid too much"), "tag-paid"], late: [t("Paid late"), "tag-paid"],
  underpaid: [t("Paid too little"), "tag-warn"], expired: [t("Not paid"), ""], cancelled: [t("Cancelled"), ""],
};

export async function paymentsView(desk: Desk, holder: HTMLElement): Promise<void> {
  const draw = (): Promise<void> => paymentsView(desk, holder);
  const { data } = await desk.ask<{ data: Payment[] }>("payments?limit=25");
  const note = problem();
  const pretend = (payment: Payment): HTMLButtonElement => {
    const act = button(t("Pretend it is paid"), () => void work(act, note, async () => {
      await desk.ask(`payments/${payment.id}/simulate`, { method: "POST", body: {} });
      toast(t("Done. Your app and your notices were told, as with a real payment."));
      await draw();
    }), "button-small button-accent");
    return act;
  };
  const waiting = (payment: Payment): boolean => payment.status === "pending" || payment.status === "detected";
  const month = h("input", { type: "month", value: new Date().toISOString().slice(0, 7), max: new Date().toISOString().slice(0, 7) });
  holder.replaceChildren(
    ...(desk.live ? [] : [h("p", { class: "notice" }, t("This shop is for practice. Buy one of your products, stop at the payment, then come back and press \"Pretend it is paid\"."))]),
    table([t("When"), t("What"), t("Amount"), t("State"), ""], data.map((payment) => [
      moment(payment.createdAt), { text: payment.description ?? payment.reference, title: payment.reference }, formatMoney(payment.amount, payment.currency as Currency, moneyLocale), tag(...(STATES[payment.status] ?? [payment.status, ""])),
      waiting(payment) ? (desk.live ? (payment.checkoutUrl ? h("a", { class: "button button-small", href: payment.checkoutUrl, target: "_blank", rel: "noopener" }, t("Open")) : "") : pretend(payment)) : "",
    ]), t("No payments yet.")), note,
    panel(t("Take them with you"), h("p", { class: "hint" }, t("A spreadsheet with every payment of a month. Finished payments are deleted after a while, so download it each month.")), form(t("Download"), async () => {
      if (!/^\d{4}-\d{2}$/.test(month.value)) throw new Say(t("Pick a month."));
      download(await paymentsFile(desk.key, month.value), `critorino-${month.value}.csv`, "text/csv");
    }, field(t("Month"), month))),
  );
}
