import { bindMenus, byId, glideTo, toast } from "../lib/dom.ts";
import { mountIcons, setIcon } from "../lib/icons.ts";
import { changed, ctx, isOpenConsole, isSending, onChange, refresh, relativeTime, saveNow, startContext, stopContext } from "./context.ts";
import { connectInto, openElsewhere, openGate, protectInto, startGate } from "./gate.ts";
import { bindMove } from "./move.ts";
import { answerOtherTabs, holdConsole, releaseConsole } from "./one-tab.ts";
import { readAgain, saveUiPrefs, uiPrefs, type OpenVault } from "./storage.ts";
import { dressSelects } from "../lib/select.ts";
import { followVersions } from "./updates.ts";
import { bindActivity, renderActivity } from "./views/activity.ts";
import { bindExchange, renderBuy, renderSwap } from "./views/exchange.ts";
import { bindKeys, renderKeys } from "./views/keys.ts";
import { renderOverview } from "./views/overview.ts";
import { bindPayments, renderPayments } from "./views/payments.ts";
import { bindPayouts, renderPayouts } from "./views/payouts.ts";
import { applyTheme, bindSettings, renderSettings } from "./views/settings.ts";
import { bindTreasury, renderTreasury } from "./views/treasury.ts";

type View = "overview" | "treasury" | "payments" | "payouts" | "buy" | "swap" | "activity" | "keys" | "settings" | "help";

const TITLES: Record<View, string> = {
  overview: "Overview",
  treasury: "Treasury",
  payments: "Payment links",
  payouts: "Payouts",
  buy: "Buy crypto",
  swap: "Swap",
  activity: "Activity",
  keys: "Keys and backup",
  settings: "Settings",
  help: "Help",
};
const RENDER: Record<View, () => void> = {
  overview: renderOverview,
  treasury: renderTreasury,
  payments: renderPayments,
  payouts: renderPayouts,
  buy: renderBuy,
  swap: renderSwap,
  activity: renderActivity,
  keys: renderKeys,
  settings: renderSettings,
  help: () => {},
};
const STALE_AFTER_MS = 5 * 60 * 1000;
const IDLE_LOCK_MS = 15 * 60 * 1000;

let view: View = "overview";
let idleTimer: number | undefined;

function viewFromHash(): View {
  const name = window.location.hash.slice(1);
  if (name.startsWith("help-")) return "help";
  // How the one screen for both was called.
  if (name === "exchange") return "buy";
  return name in TITLES ? (name as View) : "overview";
}

function showView(next: View): void {
  view = next;
  document.querySelectorAll<HTMLElement>("[data-view]").forEach((section) => { section.hidden = section.dataset["view"] !== next; });
  document.querySelectorAll<HTMLElement>(".nav [data-view-link]").forEach((link) => {
    if (link.dataset["viewLink"] === next) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  });
  byId("view-title").textContent = TITLES[next];
  document.title = `${TITLES[next]} | Critorino console`;
  closeMenu();
  if (isOpenConsole()) RENDER[next]();
  const topic = next === "help" ? document.getElementById(window.location.hash.slice(1)) : null;
  if (topic) glideTo(topic, "start");
  else window.scrollTo(0, 0);
}

function setMenu(open: boolean): void {
  byId("sidebar").classList.toggle("is-open", open);
  byId("scrim").hidden = !open;
  byId("menu").setAttribute("aria-expanded", String(open));
}

function closeMenu(): void {
  setMenu(false);
}

function setLabel(button: HTMLElement, text: string): void {
  button.querySelector(".button-label")!.textContent = text;
  button.setAttribute("aria-label", text);
}

function renderChrome(): void {
  const context = ctx();
  const scan = context.vault.data.scan;
  byId("env-tag").textContent = context.env === "mainnet" ? "Mainnet" : "Testnet";
  byId("env-dot").classList.toggle("is-test", context.env !== "mainnet");
  byId("lock").hidden = context.vault.protection !== "passphrase";
  const refreshButton = byId<HTMLButtonElement>("refresh");
  refreshButton.disabled = context.refreshing || !context.vault.data.keys;
  refreshButton.classList.toggle("is-busy", context.refreshing);
  setLabel(refreshButton, context.refreshing ? "Refreshing..." : "Refresh");
  if (!context.refreshing) byId("refresh-status").textContent = scan ? `Updated ${relativeTime(scan.at)}` : "Not read yet";
  const hide = byId("hide-balances");
  hide.setAttribute("aria-pressed", String(context.ui.hideBalances));
  setIcon(hide, context.ui.hideBalances ? "eye" : "eye-off");
  setLabel(hide, context.ui.hideBalances ? "Show balances" : "Hide balances");
  const banner = byId("banner");
  const message = context.warning ?? (context.vault.data.keys ? null : "No wallet is watched. Open Keys and backup to watch one.");
  banner.hidden = !message;
  banner.textContent = message ?? "";
}

function renderAll(): void {
  if (!isOpenConsole()) return;
  renderChrome();
  // Settings is one form, filled when it opens. Drawing it again would undo what the person has just typed.
  if (view !== "settings") RENDER[view]();
}

async function runRefresh(): Promise<void> {
  try {
    await refresh((message) => { byId("refresh-status").textContent = message; });
  } catch (error) {
    toast(error instanceof Error ? error.message : String(error));
  }
}

function wipeScreens(): void {
  for (const id of ["holdings", "treasury-table", "invoice-table", "history-table"]) byId(id).replaceChildren();
  byId("key-facts").replaceChildren();
  byId("link-result").hidden = true;
}

/** Saves and closes the console. False while money is leaving, because what was sent is still being written down. */
async function close(save = true): Promise<boolean> {
  if (isSending()) return false;
  window.clearTimeout(idleTimer);
  if (!isOpenConsole()) return true;
  if (save) await saveNow().catch(() => undefined);
  stopContext();
  document.querySelectorAll<HTMLDialogElement>("dialog[open]").forEach((dialog) => dialog.close());
  wipeScreens();
  byId("shell").hidden = true;
  releaseConsole();
  return true;
}

async function lock(next: () => void = () => void openGate()): Promise<void> {
  if (await close()) next();
  else toast("Money is leaving right now. Wait until it ends.");
}

function armIdleLock(): void {
  window.clearTimeout(idleTimer);
  if (!isOpenConsole() || ctx().vault.protection !== "passphrase") return;
  idleTimer = window.setTimeout(() => {
    if (isSending()) return armIdleLock();
    void lock().then(() => toast("Locked after 15 minutes without activity."));
  }, IDLE_LOCK_MS);
}

async function opened(open: OpenVault): Promise<void> {
  if (!(await holdConsole())) return openElsewhere(true);
  const vault = await readAgain(open);
  await startContext(vault);
  byId("gate").hidden = true;
  byId("shell").hidden = false;
  showView(viewFromHash());
  renderChrome();
  armIdleLock();
  const scan = vault.data.scan;
  if (vault.data.keys && (!scan || Date.now() - scan.at > STALE_AFTER_MS)) void runRefresh();
}

function bindShell(): void {
  mountIcons();
  bindMenus();
  document.querySelectorAll<HTMLButtonElement>("[data-view-link]").forEach((link) => {
    link.addEventListener("click", () => {
      const next = link.dataset["viewLink"] as View;
      if (window.location.hash !== `#${next}`) window.location.hash = next;
      else showView(next);
    });
  });
  window.addEventListener("hashchange", () => showView(viewFromHash()));
  byId("menu").addEventListener("click", () => setMenu(!byId("sidebar").classList.contains("is-open")));
  byId("scrim").addEventListener("click", closeMenu);
  document.addEventListener("keydown", (event) => { if (event.key === "Escape") closeMenu(); });
  byId("refresh").addEventListener("click", () => void runRefresh());
  byId("hide-balances").addEventListener("click", () => {
    const context = ctx();
    context.ui = { ...context.ui, hideBalances: !context.ui.hideBalances };
    saveUiPrefs(context.ui);
    changed();
  });
  byId("lock").addEventListener("click", () => void lock());
  for (const event of ["pointerdown", "keydown"]) document.addEventListener(event, armIdleLock, { passive: true });
  window.setInterval(() => { if (isOpenConsole() && !ctx().refreshing) renderChrome(); }, 30_000);

  bindTreasury();
  bindExchange();
  bindPayments();
  bindPayouts();
  bindActivity();
  bindSettings();
  bindMove();
  bindKeys({
    replace: () => {
      const data = { ...ctx().vault.data, keys: null, scan: null, seen: {} };
      void lock(() => connectInto(data));
    },
    reprotect: () => {
      const data = ctx().vault.data;
      void lock(() => protectInto(data));
    },
  });
  dressSelects();
  onChange(renderAll);
}

applyTheme(uiPrefs().theme);
bindShell();
startGate((vault) => void opened(vault));
async function handOver(save: boolean): Promise<boolean | null> {
  if (!isOpenConsole()) return null;
  const closed = await close(save);
  if (closed) openElsewhere(false);
  return closed;
}
answerOtherTabs(() => handOver(true), () => void handOver(false));
window.addEventListener("beforeunload", (event) => { if (isSending()) event.preventDefault(); });
void followVersions();
