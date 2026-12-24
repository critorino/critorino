import { formatAtomic } from "@critorino/core/amounts";
import { decimalsFor, networksFor } from "@critorino/core/networks";
import type { RecentEntry, RecentKind, RecentStatus } from "@critorino/core/recent";
import { helpLink, HOSTED_RAMP_API } from "@critorino/core/services";

import { byId, copyText, toast } from "../lib/dom.ts";
import { icon, type IconName } from "../lib/icons.ts";
import { checkRecent, clearRecent, recentEntries } from "../lib/recent.ts";
import { rampApiFrom, servedConfig } from "../lib/site.ts";
import { mountToolLinks } from "../lib/tools.ts";
import { relativeTime } from "./context.ts";

const CHECK_MS = 60_000;
const KIND: Record<RecentKind, { icon: IconName; name: string }> = {
  request: { icon: "payments", name: "Payment request" },
  purchase: { icon: "card", name: "Card purchase" },
  swap: { icon: "exchange", name: "Swap" },
};
const STATUS: Record<RecentStatus, { text: string; tone: string }> = {
  open: { text: "Waiting", tone: "tag-live" },
  partial: { text: "Part paid", tone: "tag-warn" },
  arrived: { text: "Money arrived", tone: "tag-paid" },
  paid: { text: "Paid", tone: "tag-paid" },
  expired: { text: "Expired", tone: "" },
  done: { text: "Delivered", tone: "tag-paid" },
  refunded: { text: "Refunded", tone: "" },
  failed: { text: "Needs support", tone: "tag-danger" },
};

let rampApi: string | null = null;
let timer: number | undefined;

/** "45 USDC on Base", from network:coin:address:amount in the smallest unit. */
function arrivedText(entry: RecentEntry): string {
  const [id = "", asset = "", , atomic = ""] = (entry.arrived ?? "").split(":");
  const network = networksFor(entry.env).find((item) => item.id === id);
  return network && /^\d+$/.test(atomic) ? `${formatAtomic(BigInt(atomic), decimalsFor(network, asset))} ${asset} on ${network.label}` : "";
}

function detail(entry: RecentEntry): string {
  const arrived = arrivedText(entry);
  if (arrived) return entry.status === "partial" ? `${arrived} so far` : arrived;
  if (entry.elsewhere) return `A payment in ${entry.elsewhere} shows only in your ${entry.elsewhere} wallet`;
  if (entry.status === "open" && entry.expiresAt) return `Open until ${new Date(entry.expiresAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}`;
  return `${KIND[entry.kind].name}, ${relativeTime(entry.createdAt)}`;
}

function row(entry: RecentEntry): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "recent-item";
  const mark = document.createElement("span");
  mark.className = "home-icon";
  mark.append(icon(KIND[entry.kind].icon));
  const text = document.createElement("div");
  text.className = "recent-text";
  const title = document.createElement("strong");
  title.textContent = entry.title;
  const line = document.createElement("span");
  line.className = "hint";
  line.textContent = detail(entry);
  text.append(title, line);
  const side = document.createElement("div");
  side.className = "recent-side";
  const amount = document.createElement("span");
  amount.className = "figure";
  amount.textContent = entry.amount;
  const status = document.createElement("span");
  status.className = `tag ${STATUS[entry.status].tone}`;
  status.textContent = entry.env === "testnet" ? `${STATUS[entry.status].text} (test)` : STATUS[entry.status].text;
  side.append(amount, status);
  const actions = document.createElement("div");
  actions.className = "recent-actions";
  const copy = document.createElement("button");
  copy.type = "button";
  copy.className = "button button-small button-quiet";
  copy.textContent = entry.url ? "Copy link" : "Copy reference";
  copy.setAttribute("aria-label", `${copy.textContent}: ${entry.title}`);
  copy.addEventListener("click", async () => toast((await copyText(entry.url ?? entry.id)) ? "Copied." : "Copying failed."));
  actions.append(copy);
  const page = entry.kind === "purchase" ? "buy" : "swap";
  const support = entry.status === "failed" ? helpLink(rampApi ?? "", HOSTED_RAMP_API, entry.kind === "purchase" ? "buy" : "conversion", entry.id, false) : null;
  if (support || (entry.kind !== "request" && entry.status === "open")) {
    const link = document.createElement("a");
    link.className = "button button-small button-quiet";
    link.href = support ?? page;
    link.textContent = support ? "Get help" : "Follow it";
    if (support) {
      link.target = "_blank";
      link.rel = "noopener";
    }
    actions.append(link);
  }
  item.append(mark, text, side, actions);
  return item;
}

function render(entries: readonly RecentEntry[]): void {
  byId("recent").hidden = !entries.length;
  byId("recent-list").replaceChildren(...entries.map(row));
}

const visible = (): boolean => !byId("gate").hidden && !document.querySelector<HTMLElement>('[data-step="start"]')!.hidden;

async function check(): Promise<void> {
  window.clearTimeout(timer);
  if (!visible()) return;
  if (document.visibilityState === "visible") render(await checkRecent(rampApi));
  timer = window.setTimeout(() => void check(), CHECK_MS);
}

/** Called each time the first screen is shown. */
export function showHome(): void {
  render(recentEntries());
  void check();
}

export async function bindHome(): Promise<void> {
  let armed = false;
  byId("recent-clear").addEventListener("click", (event) => {
    const button = event.currentTarget as HTMLButtonElement;
    if (!armed) {
      armed = true;
      button.textContent = "Press again to clear";
      window.setTimeout(() => {
        armed = false;
        button.textContent = "Clear the list";
      }, 4_000);
      return;
    }
    clearRecent();
    render([]);
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void check();
  });
  rampApi = rampApiFrom(await servedConfig());
  await mountToolLinks(rampApi);
  void check();
}
