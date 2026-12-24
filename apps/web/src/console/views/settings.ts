import type { LinkHome, LinkOrigin } from "@critorino/core/link-home";
import { poolSizeProblem } from "@critorino/core/scan";

import { bindCopy } from "../../lib/copy.ts";
import { byId, toast } from "../../lib/dom.ts";
import { apiUrl, fetchJson, linkHomeFor } from "../../lib/site.ts";
import { changed, ctx, save } from "../context.ts";
import { saveUiPrefs, type UiPrefs } from "../storage.ts";
import { lookForUpdates } from "../updates.ts";

/** Longer than the server waits for Cloudflare. */
const TUNNEL_WAIT_MS = 50_000;

export function applyTheme(theme: UiPrefs["theme"]): void {
  if (theme === "system") delete document.documentElement.dataset["theme"];
  else document.documentElement.dataset["theme"] = theme;
}

function whole(id: string, min: number, max: number, name: string): number {
  const value = Number(byId<HTMLInputElement>(id).value);
  if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(`${name} must be a whole number from ${min} to ${max}.`);
  return value;
}

const NOW: Record<LinkOrigin["kind"], string> = {
  own: "Your own address.",
  server: "This server's public address.",
  page: "The address this console is open on.",
  critorino: "The order stays in the part of the link browsers never send, so it does not reach our server.",
  local: "Only this computer can open it. Test links need your own address or a tunnel to work elsewhere.",
};

function chosenHome(): LinkHome {
  return (byId("settings-form").querySelector<HTMLInputElement>('input[name="link-home"]:checked')?.value ?? "auto") as LinkHome;
}

function showHome(): void {
  const choice = chosenHome();
  const field = byId<HTMLInputElement>("set-checkout");
  byId("own-address").hidden = choice !== "own";
  const typed = field.value.trim();
  const own = choice === "own" && URL.canParse(typed) ? typed : null;
  const now = linkHomeFor({ linkHome: choice, checkoutUrl: own }, ctx());
  const note = now.kind === "server" && ctx().tunnel ? "It stops working when you close it or close Critorino." : NOW[now.kind];
  byId("link-home-now").textContent = choice === "own" && !own ? "Enter the address below." : `New links open at ${now.origin}. ${note}`;
}

const ON_WINDOWS = /Windows/.test(navigator.userAgent);

function showTunnel(): void {
  const { canTunnel, tunnel, publicUrl } = ctx();
  byId("tunnel").hidden = !canTunnel;
  byId("link-auto-hint").textContent = canTunnel ? "The temporary address below while it is open. Otherwise critorino.com." : publicUrl ? "This server's public address." : "critorino.com, from this device.";
  byId("tunnel-note").textContent = tunnel && publicUrl
    ? `Open at ${publicUrl}. New links use it. Keep this computer on, and give each link a short deadline.`
    : "For a stall, a demo or a day without a domain. This computer serves the payment page, and those links stop working when you close Critorino. The console stays private.";
  byId("tunnel-toggle").textContent = tunnel ? "Close it" : "Open a temporary address";
}

/** The server does it, because a page cannot start a program. */
async function toggleTunnel(): Promise<void> {
  const context = ctx();
  const button = byId<HTMLButtonElement>("tunnel-toggle");
  const problem = byId("tunnel-error");
  const open = !context.tunnel;
  problem.textContent = "";
  byId("tunnel-missing").hidden = true;
  button.disabled = true;
  button.textContent = open ? "Opening..." : "Closing...";
  try {
    const { url, missing } = await fetchJson<{ url: string | null; missing?: boolean }>(apiUrl("/api/tunnel"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ open }) }, TUNNEL_WAIT_MS);
    byId("tunnel-missing").hidden = !missing;
    byId("tunnel-windows").hidden = !ON_WINDOWS;
    context.publicUrl = url;
    context.tunnel = url !== null;
    if (url) {
      context.vault.data.settings.linkHome = "auto";
      byId("settings-form").querySelector<HTMLInputElement>('input[name="link-home"][value="auto"]')!.checked = true;
      save();
    }
  } catch (error) {
    problem.textContent = error instanceof Error ? error.message : String(error);
  }
  button.disabled = false;
  showTunnel();
  showHome();
}

function checkoutUrl(): string | null {
  const raw = byId<HTMLInputElement>("set-checkout").value.trim();
  if (chosenHome() !== "own") return raw && URL.canParse(raw) ? raw.replace(/\/+$/, "") : null;
  if (!URL.canParse(raw)) throw new Error("Enter your checkout address, as in https://pay.your-store.com.");
  const url = new URL(raw);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(local && url.protocol === "http:")) throw new Error("The checkout address must start with https://.");
  return url.href.replace(/\/+$/, "");
}

export function bindSettings(): void {
  byId<HTMLFormElement>("settings-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const error = byId("settings-error");
    try {
      const depth = whole("set-depth", 1, 4000, "The deepest address");
      const problem = poolSizeProblem(depth);
      if (problem) throw new Error(problem);
      const settings = ctx().vault.data.settings;
      settings.checkoutUrl = checkoutUrl();
      settings.linkHome = chosenHome();
      settings.allocation = byId("settings-form").querySelector<HTMLInputElement>('input[name="allocation"]:checked')?.value === "pool" ? "pool" : "fresh";
      settings.poolSize = whole("set-pool", 1, 1000, "The set size");
      settings.gapLimit = whole("set-gap", 1, 200, "The empty-address limit");
      settings.maxDepth = depth;
      const theme = byId<HTMLSelectElement>("set-theme").value as UiPrefs["theme"];
      ctx().ui = { ...ctx().ui, theme, updates: byId<HTMLInputElement>("set-updates").checked };
      saveUiPrefs(ctx().ui);
      void lookForUpdates();
      applyTheme(theme);
      error.textContent = "";
      save();
      changed();
      toast("Settings saved.");
    } catch (problem) {
      error.textContent = problem instanceof Error ? problem.message : String(problem);
    }
  });
  byId("settings-form").querySelectorAll<HTMLInputElement>('input[name="link-home"]').forEach((radio) => radio.addEventListener("change", showHome));
  byId("set-checkout").addEventListener("input", showHome);
  byId("tunnel-toggle").addEventListener("click", () => void toggleTunnel());
  bindCopy(byId<HTMLButtonElement>("tunnel-copy"), byId("tunnel-command"));
  byId("settings-form").querySelectorAll<HTMLInputElement>('input[name="allocation"]').forEach((radio) => {
    radio.addEventListener("change", syncPoolField);
  });
}

function syncPoolField(): void {
  const pool = byId("settings-form").querySelector<HTMLInputElement>('input[name="allocation"]:checked')?.value === "pool";
  byId("set-pool").closest<HTMLElement>(".field")!.hidden = !pool;
}

export function renderSettings(): void {
  const { settings } = ctx().vault.data;
  byId<HTMLInputElement>("set-checkout").value = settings.checkoutUrl ?? "";
  const homeRadio = byId("settings-form").querySelector<HTMLInputElement>(`input[name="link-home"][value="${settings.linkHome}"]`);
  if (homeRadio) homeRadio.checked = true;
  showHome();
  showTunnel();
  const radio = byId("settings-form").querySelector<HTMLInputElement>(`input[name="allocation"][value="${settings.allocation}"]`);
  if (radio) radio.checked = true;
  byId<HTMLInputElement>("set-pool").value = String(settings.poolSize);
  byId<HTMLInputElement>("set-gap").value = String(settings.gapLimit);
  byId<HTMLInputElement>("set-depth").value = String(settings.maxDepth);
  byId<HTMLSelectElement>("set-theme").value = ctx().ui.theme;
  byId<HTMLInputElement>("set-updates").checked = ctx().ui.updates;
  syncPoolField();
}
