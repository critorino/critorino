import { HOSTED_SITE } from "@critorino/core/services";
import { newerVersion, type Latest, type NewerVersion } from "@critorino/core/updates";

import { byId } from "../lib/dom.ts";
import { apiUrl, fetchJson, servedConfig, type ServedConfig } from "../lib/site.ts";
import { saveUiPrefs, uiPrefs } from "./storage.ts";

type Source = NonNullable<ServedConfig["updates"]>;
interface Kept {
  at: number;
  latest: Latest;
  hidden?: string;
}

const KEPT = "critorino.latest.v1";
const HOUR_MS = 3_600_000;
const DAY_MS = 24 * HOUR_MS;

/** The phone app names its version in the page when it came from our site. A store's copy does not: the store itself tells people. */
const appVersion = document.querySelector<HTMLMetaElement>('meta[name="critorino-app"]')?.content;

let source: Source | null = null;
/** An urgent notice comes back the next time the program is opened. */
let hiddenForNow = "";

function kept(): Kept | null {
  try {
    return JSON.parse(localStorage.getItem(KEPT) ?? "null") as Kept | null;
  } catch {
    return null;
  }
}

function notice(from: Source, news: NewerVersion): HTMLElement {
  const box = document.createElement("div");
  box.className = `notice update${news.urgent ? " notice-danger" : ""}`;
  box.setAttribute("role", "status");
  const text = document.createElement("div");
  const title = document.createElement("strong");
  title.textContent = news.urgent ? `Version ${news.version} fixes a security problem` : `Version ${news.version} is out`;
  const line = document.createElement("p");
  line.textContent = `You have ${from.version}. ${news.urgent ? "Change to the new one before you move money. " : ""}Your wallets and requests stay when you change.`;
  text.append(title, line);
  const actions = document.createElement("div");
  actions.className = "row-actions";
  const get = document.createElement("a");
  get.className = "button button-small button-primary";
  get.href = `${from.site}/#download`;
  get.target = "_blank";
  get.rel = "noreferrer";
  get.textContent = `Get version ${news.version}`;
  const later = document.createElement("button");
  later.type = "button";
  later.className = "button button-small button-quiet";
  later.textContent = "Not now";
  later.addEventListener("click", () => {
    if (news.urgent) hiddenForNow = news.version;
    else localStorage.setItem(KEPT, JSON.stringify({ ...kept(), hidden: news.version }));
    show();
  });
  actions.append(get, later);
  box.append(text, actions);
  return box;
}

function show(): void {
  if (!source) return;
  const from = source;
  const saved = kept();
  const wanted = uiPrefs().updates;
  byId<HTMLInputElement>("home-updates").checked = wanted;
  const news = wanted && saved ? newerVersion(from.version, saved.latest) : null;
  const hidden = news && news.version === (news.urgent ? hiddenForNow : saved?.hidden);
  document.querySelectorAll<HTMLElement>("[data-update]").forEach((place) => place.replaceChildren(...(news && !hidden ? [notice(from, news)] : [])));
}

/** Asks once a day at most. A failed try does not count, so a computer that was offline asks again within the hour. */
export async function lookForUpdates(): Promise<void> {
  if (!source) return;
  const saved = kept();
  if (uiPrefs().updates && !(saved && Math.abs(Date.now() - saved.at) < DAY_MS)) {
    const latest = await fetchJson<Latest>(appVersion ? `${source.site}/downloads.json` : apiUrl("/api/latest")).catch(() => null);
    if (latest) localStorage.setItem(KEPT, JSON.stringify({ ...saved, at: Date.now(), latest }));
  }
  show();
}

export async function followVersions(): Promise<void> {
  source = appVersion ? { version: appVersion, site: HOSTED_SITE } : ((await servedConfig())?.updates ?? null);
  if (!source) return;
  const about = `You have version ${source.version}. Once a day, while it is open, Critorino asks ${new URL(source.site).host} which one is the newest. That site sees this ${appVersion ? "phone" : "computer"}'s internet address, and nothing about your wallets.`;
  document.querySelectorAll<HTMLElement>("[data-versions]").forEach((part) => { part.hidden = false; });
  document.querySelectorAll<HTMLElement>("[data-version-note]").forEach((part) => { part.textContent = about; });
  byId<HTMLInputElement>("home-updates").addEventListener("change", (event) => {
    saveUiPrefs({ ...uiPrefs(), updates: (event.currentTarget as HTMLInputElement).checked });
    void lookForUpdates();
  });
  await lookForUpdates();
  window.setInterval(() => void lookForUpdates(), HOUR_MS);
}
