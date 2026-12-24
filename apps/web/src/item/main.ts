import { formatMoney } from "@critorino/core/summary";

import { wearBrand } from "../lib/brand.ts";
import { byId, copyText } from "../lib/dom.ts";
import { ApiFailure, ask } from "../lib/hosted-api.ts";
import { applyStaticText, language } from "../lib/i18n.ts";
import { mountIcons } from "../lib/icons.ts";
import { keep, recall } from "../lib/store.ts";

type Kind = "once" | "subscription" | "credits";
interface Offer {
  id: string;
  kind: Kind;
  name: string;
  description: string | null;
  image: string | null;
  price: string;
  months: number | null;
  credits: number | null;
  coins: string[];
  card: boolean;
  delivers: boolean;
}
interface OfferPage extends Offer {
  forSale: boolean;
  seller: { name: string | null; color: string | null; logo: string | null; test: boolean };
}
interface Order { checkoutUrl: string | null }
interface Pass {
  paid: boolean;
  status: "active" | "waiting" | "ended" | "used_up" | "unpaid" | "revoked";
  product: Offer;
  until: string | null;
  credits: number | null;
  delivers: string | null;
  payment: Order | null;
  lastPayment: string | null;
  renewUrl: string | null;
}

const STORE = "critorino.passes";
const POLL_MS = 8_000;
const PASS = /^pass_[0-9a-f]{20}_[0-9a-f]{32}$/;
const { t, f, locale, region } = language();
const show = (id: string, visible: boolean): void => { byId(id).hidden = !visible; };

const SAY: Record<string, string> = {
  offline: "There was no answer. Check your connection and try again.",
  shop_halted: "Our support switched this shop off. If you paid for something here, write to them.",
  no_product: "This product does not exist. Check the link with the seller.",
  not_for_sale: "This is no longer for sale. Ask the seller what replaced it.",
  one_at_a_time: "Somebody else is paying the seller right now. Try again in a few minutes.",
  finish_first: "You already have payments waiting for this seller. Pay one of them, or try again in half an hour.",
  not_taking_customers: "The seller is not taking new customers right now.",
  invalid_pass: "That pass does not open anything. Check that you copied all of it.",
  access_revoked: "The seller closed this purchase. Ask them why.",
  rate_limited: "Too many tries. Wait a minute.",
};
const explain = (error: unknown): string => t(SAY[error instanceof ApiFailure ? error.code : ""] ?? "The seller cannot take this payment right now. Nothing was charged. Try again later.");

const passes = (): Record<string, string> => recall<Record<string, string>>(STORE) ?? {};
/** Where a browser keeps nothing, the pass is still on the page to be copied. */
const keepPass = (product: string, pass: string): void => keep(STORE, { ...passes(), [product]: pass });

let offer: OfferPage;
let pass: string | null = null;
let timer = 0;

const longDate = (iso: string): string => new Intl.DateTimeFormat(region, { dateStyle: "long" }).format(new Date(iso));
const count = (value: number): string => new Intl.NumberFormat(region).format(value);

function terms(): string {
  if (offer.kind === "credits") return f("For {count} credits, to use when you want.", { count: count(offer.credits ?? 0) });
  if (offer.kind === "subscription") return offer.months === 1 ? t("For one month. It does not renew by itself.") : f("For {count} months. It does not renew by itself.", { count: offer.months ?? 0 });
  return t("One payment. No account needed.");
}

function renderOffer(): void {
  const { seller } = offer;
  document.title = offer.name;
  if (seller.name) wearBrand({ name: seller.name, color: seller.color, logo: seller.logo });
  show("test-tag", seller.test);
  byId("item-name").textContent = offer.name;
  byId("item-text").textContent = offer.description ?? "";
  show("item-text", offer.description !== null);
  const image = byId<HTMLImageElement>("item-image");
  if (offer.image) {
    image.addEventListener("load", () => { image.hidden = false; }, { once: true });
    image.src = offer.image;
  }
  byId("price").textContent = formatMoney(offer.price, "USD", region);
  byId("terms").textContent = terms();
  byId("methods").textContent = offer.card ? f("In {coins}, or by card. The card provider may ask you for an ID.", { coins: offer.coins.join(", ") }) : f("In {coins}, or another coin converted for the seller.", { coins: offer.coins.join(", ") });
  const buy = byId<HTMLButtonElement>("buy");
  buy.disabled = !offer.forSale;
  if (!offer.forSale) byId("buy-error").textContent = t(SAY["not_for_sale"]!);
  show("stage-loading", false);
  show("stage-item", true);
}

/** Addresses in the text become links; everything else stays text. */
function linked(text: string): Node[] {
  return text.split(/(https:\/\/[^\s<>"']+)/).map((part, index) => {
    if (index % 2 === 0) return document.createTextNode(part);
    const link = document.createElement("a");
    link.href = part;
    link.textContent = part;
    link.rel = "noopener noreferrer";
    link.target = "_blank";
    return link;
  });
}

const TITLES: Record<Kind, string> = { once: "It is yours", subscription: "Your subscription is running", credits: "Your credits are ready" };

function renderPass(held: Pass): void {
  const waiting = held.status === "waiting";
  const over = held.status === "ended" || held.status === "used_up" || held.status === "revoked";
  show("offer", !held.paid && !over);
  show("owned", held.paid || over);
  byId("buy").textContent = waiting ? t("Continue to the payment") : t("Pay");
  if (!held.paid && !over) return;
  byId("owned-tag").textContent = held.paid ? t("Paid") : held.status === "revoked" ? t("Closed") : t("Finished");
  byId("owned-tag").className = held.paid ? "tag tag-paid" : "tag";
  byId("owned-title").textContent = held.paid ? t(TITLES[held.product.kind]) : held.status === "revoked" ? t(SAY["access_revoked"]!) : held.product.kind === "credits" ? t("You used all your credits") : t("Your subscription ended");
  const state = byId("owned-state");
  state.textContent = held.credits !== null ? f("{count} credits left.", { count: count(held.credits) }) : held.until ? f(held.paid ? "It runs until {date}." : "It ended on {date}.", { date: longDate(held.until) }) : "";
  state.hidden = !state.textContent;
  const delivers = byId("delivers");
  delivers.replaceChildren(...linked(held.delivers ?? ""));
  delivers.hidden = !held.delivers;
  const more = byId<HTMLButtonElement>("more");
  more.hidden = !held.renewUrl || held.status === "revoked" || !offer.forSale;
  more.textContent = held.payment ? t("Continue to the payment") : held.product.kind === "credits" ? t("Buy more credits") : t("Add more time");
  byId("pass").textContent = pass;
}

/** Only on a site that runs a Telegram bot, and only while there is something left to say. */
function renderRemind(held: Pass): void {
  const box = document.getElementById("remind-box");
  if (!box) return;
  const waiting = held.status === "waiting";
  box.hidden = !waiting && !(held.paid && held.product.kind === "subscription");
  byId("remind").lastChild!.textContent = waiting ? t("Tell me on Telegram when it arrives") : t("Remind me on Telegram before it ends");
}

async function follow(): Promise<void> {
  window.clearTimeout(timer);
  if (!pass) return;
  try {
    const held = await ask<Pass>("pass", { token: pass });
    renderPass(held);
    renderRemind(held);
    if (held.payment || (!held.paid && held.status === "waiting")) timer = window.setTimeout(() => void follow(), POLL_MS);
  } catch (error) {
    if (error instanceof ApiFailure && error.code === "invalid_pass") pass = null;
    else timer = window.setTimeout(() => void follow(), POLL_MS);
  }
}

async function buy(button: HTMLButtonElement, problem: HTMLElement): Promise<void> {
  problem.textContent = "";
  button.disabled = true;
  try {
    const here = `${window.location.origin}${window.location.pathname}#${offer.id}`;
    const sale = await ask<{ payment: Order; pass: string }>(`products/${offer.id}/buy`, { method: "POST", body: { ...(pass ? { pass } : {}), returnUrl: here, ...(locale === "es" ? { language: "es" } : {}) } });
    pass = sale.pass;
    keepPass(offer.id, pass);
    if (!sale.payment.checkoutUrl) throw new ApiFailure("", "");
    window.location.assign(sale.payment.checkoutUrl);
  } catch (error) {
    if (error instanceof ApiFailure && error.code === "already_paid") return void follow();
    problem.textContent = explain(error);
  } finally {
    button.disabled = false;
  }
}

async function start(): Promise<void> {
  mountIcons();
  applyStaticText(document, t);
  const [id = "", given = ""] = window.location.hash.slice(1).split("&pass=");
  try {
    offer = await ask<OfferPage>(`products/${encodeURIComponent(id)}`);
  } catch (error) {
    show("stage-loading", false);
    show("stage-error", true);
    byId("error-body").textContent = error instanceof ApiFailure && SAY[error.code] ? explain(error) : t(SAY["no_product"]!);
    return;
  }
  renderOffer();
  if (PASS.test(given)) {
    keepPass(offer.id, given);
    window.history.replaceState(null, "", `#${offer.id}`);
  }
  pass = passes()[offer.id] ?? null;
  await follow();
}

byId("buy").addEventListener("click", () => void buy(byId<HTMLButtonElement>("buy"), byId("buy-error")));
byId("more").addEventListener("click", () => void buy(byId<HTMLButtonElement>("more"), byId("more-error")));
byId("have-pass").addEventListener("click", () => {
  show("pass-form", byId("pass-form").hidden);
  if (!byId("pass-form").hidden) byId("pass-input").focus();
});
byId<HTMLFormElement>("pass-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const typed = byId<HTMLInputElement>("pass-input").value.trim();
  const problem = byId("pass-error");
  problem.textContent = "";
  try {
    if (!PASS.test(typed)) throw new ApiFailure("invalid_pass", "");
    const held = await ask<Pass>("pass", { token: typed });
    if (held.product.id !== offer.id) throw new ApiFailure("invalid_pass", "");
    pass = typed;
    keepPass(offer.id, typed);
    renderPass(held);
    renderRemind(held);
  } catch (error) {
    problem.textContent = explain(error);
  }
});
byId("pass-copy").addEventListener("click", async () => {
  const button = byId("pass-copy");
  button.lastChild!.textContent = (await copyText(pass ?? "")) ? t("Copied") : t("Select and copy");
  window.setTimeout(() => { button.lastChild!.textContent = t("Copy"); }, 1600);
});
document.getElementById("remind")?.addEventListener("click", async () => {
  const button = byId<HTMLButtonElement>("remind");
  byId("remind-error").textContent = "";
  button.disabled = true;
  try {
    window.location.assign((await ask<{ url: string }>("pass/telegram", { method: "POST", token: pass ?? "" })).url);
  } catch {
    byId("remind-error").textContent = t("Telegram is not answering right now. Try again later.");
  } finally {
    button.disabled = false;
  }
});
window.addEventListener("hashchange", () => window.location.reload());
document.addEventListener("visibilitychange", () => { if (!document.hidden) void follow(); });
void start();
