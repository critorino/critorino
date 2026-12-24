import { toast } from "../lib/dom.ts";
import { networkName } from "@critorino/core/network-names";
import { f, pageLocale, t } from "../lib/page-language.ts";
import { el, renderTable } from "../lib/table.ts";
import type { Account, Desk, License } from "./desk.ts";
import { button, copyRow, field, form, h, panel, problem, Say, tag, work } from "./ui.ts";

const POLL_MS = 15_000;
/** The payment for a license stays open for an hour. Later a new one is asked for instead. */
const ATTEMPT_MS = 50 * 60_000;
/** The length somebody chose on the license page, as in /shop#plus-3. */
const ASKED = Number(/^#plus-(\d+)$/.exec(window.location.hash)?.[1]);
const CURRENCIES = ["USD", "COP", "MXN", "EUR", "ARS", "BRL", "PEN", "CLP", "UYU", "GTQ", "DOP", "CRC", "BOB", "PYG", "GBP", "CAD"];
const day = (iso: string): string => new Intl.DateTimeFormat(pageLocale, { dateStyle: "long" }).format(new Date(iso));

interface Report {
  currency: string | null;
  payments: number;
  value: string;
  withoutValue: number;
  coins: { network: string; coin: string; payments: number; received: string; value: string }[];
}
interface Domain { domain: string | null; working: boolean; record: { type: string; name: string; value: string } | null }

const INCLUDED: readonly (readonly [title: string, text: string, only?: keyof License["includes"]])[] = [
  [t("Subscriptions and credits for every customer"), t("We keep each customer's time and credits, warn you before they run out and answer your app when it asks. The first 10 customers are free.")],
  [t("A monthly report in your own money"), t("What each payment was worth on the day it arrived, added up and ready for your accountant.")],
  [t("Your own web address"), t("Payment pages open on an address such as pay.yourshop.com, and we keep it running."), "ownAddress"],
  [t("Payouts on a later day"), t("Sign the next months in the Critorino console. We send each payment on its day and pay the network fee."), "payouts"],
  [t("A year of history"), t("Finished payments stay for 365 days instead of 30.")],
];

let attempt = { of: "", key: "", at: 0 };
let timer = 0;

function licensePanel(desk: Desk, redraw: () => void): HTMLElement {
  const { license } = desk;
  const state = license.active ? h("p", {}, tag(t("Active"), "tag-paid"), ` ${license.until ? f("It runs until {date}.", { date: day(license.until) }) : ""}`) : h("p", {}, t("Everything you need to sell is free. A license adds work we do for you every day."));
  const list = h("ul", { class: "shop-included" }, ...INCLUDED.filter(([, , only]) => !only || license.includes[only]).map(([title, text]) => h("li", {}, h("strong", {}, title), h("span", {}, text))));
  if (!license.sale) return panel(t("License"), state, list, h("p", { class: "hint" }, t("Licenses are not on sale yet.")));
  if (!desk.live) return panel(t("License"), state, list, h("p", { class: "hint" }, license.includes.ownAddress ? t("Licenses are for shops with real payments. In practice everything here is open for free, except your own web address.") : t("Licenses are for shops with real payments. In practice everything here is open for free.")));

  const terms = license.sale.terms;
  const monthly = (priceUsd: string, months: number): string => (Math.round((Number(priceUsd) * 100) / months) / 100).toFixed(2);
  const asked = terms.findIndex(({ months }) => months === ASKED);
  const chosen = asked < 0 ? terms.length - 1 : asked;
  const cards = terms.map(({ months, priceUsd }, index) => h("label", { class: "term-card" },
    h("input", { type: "radio", name: "license-months", value: String(months), checked: index === chosen }),
    h("span", { class: "term-length" }, months === 1 ? t("1 month") : f("{count} months", { count: months })), h("strong", { class: "figure" }, `$${priceUsd}`),
    months > 1 ? h("span", { class: "hint" }, f("about ${price} a month", { price: monthly(priceUsd, months) })) : null));
  const paid = h("div", { class: "shop-actions", live: "polite" });
  const follow = async (before: string | null): Promise<void> => {
    const now = await desk.ask<License>("license").catch(() => null);
    if (now?.active && now.until !== before) {
      attempt = { of: "", key: "", at: 0 };
      desk.license = now;
      toast(t("Paid. Your license is running."));
      return redraw();
    }
    timer = window.setTimeout(() => void follow(before), POLL_MS);
  };
  return panel(t("License"), state, list, form(license.active ? t("Add this time") : t("Get the payment link"), async () => {
    const months = Number(cards.map((card) => card.querySelector("input")!).find((input) => input.checked)!.value);
    if (attempt.of !== String(months) || Date.now() - attempt.at > ATTEMPT_MS) attempt = { of: String(months), key: crypto.randomUUID(), at: Date.now() };
    const order = await desk.ask<{ amountUsd: string; payment: { checkoutUrl: string | null } }>("license", { method: "POST", retry: attempt.key, body: { months } });
    if (!order.payment.checkoutUrl) throw new Say(t("No payment can be started right now. Nothing was charged. Try again in a few minutes."));
    paid.replaceChildren(h("a", { class: "button button-accent button-go", href: order.payment.checkoutUrl, target: "_blank", rel: "noopener" }, f("Pay ${price}", { price: order.amountUsd })), h("p", { class: "hint" }, t("It starts about a minute after the payment arrives.")), h("p", { class: "hint" }, h("a", { href: "/terms#10-licenses", target: "_blank", rel: "noopener" }, t("You can change your mind for 14 days."))));
    window.clearTimeout(timer);
    timer = window.setTimeout(() => void follow(license.until), POLL_MS);
  }, h("fieldset", {}, h("legend", { class: "label" }, t("One payment, nothing renews. All include the same.")), h("div", { class: "term-list" }, ...cards))), paid);
}

function reportPanel(desk: Desk, allowed: boolean): HTMLElement {
  const month = h("input", { type: "month", value: new Date().toISOString().slice(0, 7), max: new Date().toISOString().slice(0, 7) });
  const result = h("div", { class: "shop-report", live: "polite" });
  const currency = h("select", { class: "shop-short" }, ...[...new Set([desk.account.reportCurrency ?? "USD", ...CURRENCIES])].map((code) => h("option", { value: code }, code)));
  const note = problem();
  const save = button(t("Use this money"), () => void work(save, note, async () => {
    const { reportCurrency } = await desk.ask<Account>("merchant", { method: "PATCH", body: { reportCurrency: currency.value } });
    desk.account.reportCurrency = reportCurrency;
    toast(f("From now on payments are valued in {currency}.", { currency: reportCurrency ?? "" }));
  }));
  if (!allowed) return panel(t("Monthly report"), h("p", { class: "hint" }, t("It starts counting when you have a license, because each payment is valued on the day it arrives.")));
  return panel(t("Monthly report"),
    h("div", { class: "shop-pair" }, field(t("Your money"), currency, desk.account.reportCurrency ? f("Payments are valued in {currency}.", { currency: desk.account.reportCurrency }) : t("Choose it now: payments that arrived before have no value written down."))), h("div", { class: "shop-actions" }, save), note,
    form(t("Show the month"), async () => {
      const report = await desk.ask<Report>(`report?month=${month.value}`);
      const table = el("table", "table");
      renderTable(table, [t("Coin"), t("Network"), t("Payments"), t("Received"), t("Worth")], report.coins.map((row) => [row.coin, networkName(row.network), String(row.payments), row.received, report.currency ? `${new Intl.NumberFormat(pageLocale, { minimumFractionDigits: 2 }).format(Number(row.value))} ${report.currency}` : ""]), t("Nothing arrived that month."));
      result.replaceChildren(
        h("p", { class: "shop-total figure" }, report.currency ? `${new Intl.NumberFormat(pageLocale, { minimumFractionDigits: 2 }).format(Number(report.value))} ${report.currency}` : f("{count} payments", { count: report.payments })),
        h("div", { class: "table-wrap" }, table),
        h("p", { class: "hint" }, `${t("Market value within minutes of each payment. Refunds you sent are not included.")}${report.withoutValue ? ` ${f("{count} have no value, because they arrived before you chose your money or while no price could be read.", { count: report.withoutValue })}` : ""}`));
    }, field(t("Month"), month)), result);
}

async function domainPanel(desk: Desk, allowed: boolean): Promise<HTMLElement> {
  const title = t("Your own web address");
  if (!allowed) return panel(title, h("p", { class: "hint" }, t("Comes with a license.")));
  const box = panel(title);
  const draw = (state: Domain): void => {
    const note = problem();
    const check = button(t("Check it now"), () => void work(check, note, async () => draw(await desk.ask<Domain>("domain/check", { method: "POST", body: {} }))), "button-small", "refresh");
    const stop = button(t("Stop using it"), () => void work(stop, note, async () => { await desk.ask("domain", { method: "DELETE" }); draw({ domain: null, working: false, record: null }); }), "button-small button-quiet");
    const name = h("input", { autocomplete: "off", spellcheck: false, placeholder: "pay.yourshop.com" });
    box.replaceChildren(h("h3", {}, title), ...(state.record ? [
      h("p", {}, tag(state.working ? t("Working") : t("Waiting for the record"), state.working ? "tag-paid" : "tag-warn"), ` ${state.domain}`),
      ...(state.working ? [h("p", { class: "hint" }, t("New payment links open there."))] : [
        h("p", {}, t("Go to where you manage your domain and add this record. It can take from minutes to a day to be seen.")),
        h("dl", { class: "shop-record" }, h("dt", {}, t("Type")), h("dd", {}, h("code", {}, state.record.type)), h("dt", {}, t("Name")), h("dd", {}, copyRow(state.record.name)), h("dt", {}, t("Value")), h("dd", {}, copyRow(state.record.value))),
      ]),
      h("div", { class: "shop-actions" }, check, stop), note,
    ] : [form(t("Use this address"), async () => {
      if (!/^[a-z0-9-]+(\.[a-z0-9-]+){2,}$/i.test(name.value.trim())) throw new Say(t("Write a name under a domain you own, such as pay.yourshop.com."));
      draw(await desk.ask<Domain>("domain", { method: "POST", body: { domain: name.value.trim() } }));
    }, field(t("Address"), name, t("Use a name in front of your domain. The domain itself is where your site lives.")))]));
  };
  draw(await desk.ask<Domain>("domain").catch(() => ({ domain: null, working: false, record: null })));
  return box;
}

export async function plusView(desk: Desk, holder: HTMLElement): Promise<void> {
  window.clearTimeout(timer);
  const redraw = (): void => void plusView(desk, holder);
  const allowed = desk.license.active;
  holder.replaceChildren(licensePanel(desk, redraw), reportPanel(desk, allowed || !desk.live), ...(desk.license.includes.ownAddress ? [await domainPanel(desk, allowed && desk.live)] : []));
}

