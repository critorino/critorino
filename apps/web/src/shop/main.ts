import { bindMenus, byId, toast } from "../lib/dom.ts";
import { KEY_PATTERN, newKey } from "../lib/hosted-api.ts";
import { icon, mountIcons, type IconName } from "../lib/icons.ts";
import { t } from "../lib/page-language.ts";
import { Desk } from "./desk.ts";
import { homeView } from "./home.ts";
import { keyView, welcomePanel } from "./key.ts";
import { lookView } from "./look.ts";
import { moneyView } from "./money.ts";
import { noticesView } from "./notices.ts";
import { customersView, paymentsView } from "./people.ts";
import { plusView } from "./plus.ts";
import { productsView } from "./products.ts";
import { forgetShop, openSaved, savedShop, saveShop, stayOpen, stillOpen } from "./saved.ts";
import { button, confirmed, h, reason, Say, tag, work } from "./ui.ts";

type View = "home" | "products" | "customers" | "payments" | "money" | "notices" | "look" | "plus" | "key";
const GROUPS: readonly (readonly [string, readonly (readonly [View, string, IconName])[]])[] = [
  [t("Your shop"), [["home", t("Start"), "overview"], ["products", t("Products"), "store"], ["customers", t("Customers"), "people"], ["payments", t("Payments"), "payments"]]],
  [t("Settings"), [["money", t("Addresses"), "treasury"], ["notices", t("Notices"), "bell"], ["look", t("Look"), "eye"], ["plus", t("License"), "spark"], ["key", t("Password"), "lock"]]],
];
const VIEWS = GROUPS.flatMap(([, views]) => views);

let desk: Desk | null = null;
let turn = 0;

async function show(view: View): Promise<void> {
  if (!desk) return;
  const mine = (turn += 1);
  document.querySelectorAll<HTMLButtonElement>(".shop-tabs button").forEach((tab) => {
    const chosen = tab.dataset["view"] === view;
    tab.setAttribute("aria-current", chosen ? "page" : "false");
    if (chosen) tab.scrollIntoView({ block: "nearest", inline: "center" });
  });
  if (window.location.hash !== `#${view}`) window.history.replaceState(null, "", `#${view}`);
  // Each view draws on its own piece of the page, so a slow one that finishes late cannot cover the one that is open.
  const holder = h("div", { class: "shop-view" });
  byId("shop-view").replaceChildren(holder);
  const waiting = window.setTimeout(() => { if (!holder.childElementCount) holder.append(h("p", { class: "hint" }, t("One moment..."))); }, 400);
  const open = (next: string): void => void show(next as View);
  try {
    if (view === "home") homeView(desk, holder, open);
    else if (view === "products") productsView(desk, holder, open);
    else if (view === "customers") await customersView(desk, holder);
    else if (view === "payments") await paymentsView(desk, holder);
    else if (view === "money") moneyView(desk, holder);
    else if (view === "notices") await noticesView(desk, holder);
    else if (view === "look") lookView(desk, holder);
    else if (view === "plus") await plusView(desk, holder);
    else keyView(desk, holder, (key) => { if (key) void enter(key, true); else leave(); });
  } catch (error) {
    if (mine === turn) holder.replaceChildren(h("p", { class: "notice notice-danger", role: "alert" }, reason(error)), button(t("Try again"), () => void show(view), "", "refresh"));
  } finally {
    window.clearTimeout(waiting);
  }
}

/** `#plus-3` is the license with 3 months chosen. */
const viewInAddress = (): View => VIEWS.find(([view]) => view === window.location.hash.slice(1).split("-")[0])?.[0] ?? "home";

function renderDesk(fresh: boolean): void {
  const { account, live } = desk!;
  byId("shop-gate").hidden = true;
  byId("shop-about").hidden = true;
  byId("shop-stage").hidden = true;
  const place = byId("shop-desk");
  place.hidden = false;
  byId("shop-name").textContent = account.label ?? t("My shop");
  byId("shop-mode").replaceChildren(live ? tag(t("Real payments"), "tag-paid") : tag(t("Practice, no real money"), "tag-warn"));
  byId("shop-tabs").replaceChildren(...GROUPS.map(([name, views]) => h("div", { class: "shop-group", role: "group", label: name }, h("p", { class: "label" }, name), ...views.map(([view, label, glyph]) => {
    const tab = h("button", { type: "button", on: { click: () => void show(view) } }, icon(glyph), label);
    tab.dataset["view"] = view;
    return tab;
  }))));
  if (!fresh) return void show(viewInAddress());
  const start = button(t("I saved it, continue"), () => void show(viewInAddress()), "button-accent button-go");
  byId("shop-view").replaceChildren(h("div", { class: "shop-view" }, welcomePanel(desk!), h("div", { class: "shop-actions" }, start)));
  document.querySelectorAll(".shop-tabs button").forEach((tab) => tab.setAttribute("aria-current", "false"));
}

async function enter(key: string, fresh = false): Promise<void> {
  const next = new Desk(key);
  await next.load();
  desk = next;
  stayOpen(key);
  renderDesk(fresh);
  window.scrollTo({ top: 0 });
}

/** Without the password there is no way back, so nobody goes out by accident. */
async function signOut(): Promise<void> {
  if (!(await confirmed(t("Sign out of this shop?"), t("You need its password to come back. If you have not saved it, stay and copy it in Password."), t("Sign out"), t("Stay")))) return;
  forgetShop();
  leave();
}

function leave(): void {
  desk = null;
  turn += 1;
  stayOpen(null);
  byId("shop-desk").hidden = true;
  byId("shop-gate").hidden = false;
  byId("shop-about").hidden = false;
  byId("shop-stage").hidden = false;
  window.history.replaceState(null, "", window.location.pathname);
  showSaved();
}

function showSaved(): void {
  const saved = savedShop();
  byId("saved-form").hidden = !saved;
  if (saved) byId("saved-name").textContent = saved.name;
}

async function returnToSaved(): Promise<void> {
  const saved = savedShop();
  if (!saved) return showSaved();
  await enter(await openSaved(saved).catch(() => {
    forgetShop();
    showSaved();
    throw new Say(t("This browser no longer has it. Sign in with the password of your shop."));
  }));
}

function bindGate(): void {
  byId<HTMLFormElement>("new-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const send = byId<HTMLButtonElement>("new-submit");
    const note = byId("new-note");
    void work(send, byId("new-error"), async () => {
      const label = byId<HTMLInputElement>("new-name").value.trim();
      if (!label) throw new Say(t("Write the name of your shop."));
      const mode = document.querySelector<HTMLInputElement>('input[name="new-mode"]:checked')?.value === "live" ? "live" : "test";
      note.textContent = t("Solving the puzzle. It takes a few seconds...");
      try {
        await enter(await newKey(mode, label), true);
      } finally {
        note.textContent = t("No email and no form. Your browser solves a small puzzle instead, which takes a few seconds.");
      }
    });
  });
  byId<HTMLFormElement>("key-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const typed = byId<HTMLInputElement>("key-input");
    void work(byId<HTMLButtonElement>("key-submit"), byId("key-error"), async () => {
      if (!KEY_PATTERN.test(typed.value.trim())) throw new Say(t("That password does not open a shop. Check that you copied all of it."));
      const key = typed.value.trim();
      await enter(key);
      if (byId<HTMLInputElement>("key-stay").checked) await saveShop(key, desk!.account.label ?? t("My shop")).catch(() => toast(t("This browser does not allow it.")));
      typed.value = "";
    });
  });
  byId<HTMLFormElement>("saved-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void work(byId<HTMLButtonElement>("saved-submit"), byId("saved-error"), returnToSaved);
  });
  byId("saved-forget").addEventListener("click", () => {
    forgetShop();
    showSaved();
    toast(t("You signed out on this device."));
  });
  byId("shop-leave").addEventListener("click", () => void signOut());
}

window.addEventListener("hashchange", () => { if (desk) void show(viewInAddress()); });
mountIcons();
bindMenus();
bindGate();
showSaved();
if (window.location.hash.startsWith("#plus")) document.querySelector<HTMLInputElement>('input[name="new-mode"][value="live"]')!.checked = true;
const key = stillOpen();
if (key) void enter(key).catch(() => leave());
else if (savedShop()) void work(byId<HTMLButtonElement>("saved-submit"), byId("saved-error"), returnToSaved);
