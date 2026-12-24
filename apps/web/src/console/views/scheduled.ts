import { openEvm } from "@critorino/chains/evm";
import type { SpendingKey } from "@critorino/chains/keys";
import { canSchedule, signPayments } from "@critorino/chains/schedule";
import { formatAtomic, parseAmountToAtomic } from "@critorino/core/amounts";
import { decimalsFor, type Network } from "@critorino/core/networks";
import { paydays, type PayoutList, type PayoutPerson } from "@critorino/core/payouts";
import { HOSTED_API, HOSTED_SITE } from "@critorino/core/services";

import { byId, toast } from "../../lib/dom.ts";
import { native } from "../../lib/native.ts";
import { el, renderTable } from "../../lib/table.ts";
import { ctx, formatAmount, saveNow } from "../context.ts";
import { confirmAction } from "../dialogs.ts";

/* Payouts that our service sends on a later day. Only signatures leave this console, never a key. */

export interface LaterPlan {
  network: Network;
  asset: string;
  from: string;
  people: readonly PayoutPerson[];
  total: bigint;
  name: string;
  key: () => SpendingKey;
}

interface Form {
  plan: () => LaterPlan;
  chosen: () => { network: Network | undefined; asset: string };
  usingSaved: () => boolean;
  wipe: () => void;
}

interface Scheduled {
  id: string;
  name: string;
  status: "scheduled" | "needs_funds" | "sending" | "paid" | "partly_paid" | "missed" | "cancelled";
  at: string;
  people: number;
  total: string;
  stillToPay: string;
  coin: string;
}

const KEY = /^crt_(live|test)_[0-9a-f]{48}$/;
const PEOPLE_AT_ONCE = 100;
const WINDOW_DAYS = 7;
const NAMES: Record<Scheduled["status"], [text: string, className: string]> = {
  scheduled: ["Signed", "tag"], needs_funds: ["Needs USDC", "tag tag-danger"], sending: ["Sending", "tag"], paid: ["Paid", "tag tag-paid"], partly_paid: ["Paid in part", "tag tag-danger"], missed: ["Not paid", "tag tag-danger"], cancelled: ["Cancelled", "tag"],
};

const field = <T extends HTMLElement = HTMLInputElement>(id: string): T => byId<T>(id);
const setError = (text: string): void => { byId("later-error").textContent = text; };
let form: Form;
let loaded = "";

async function ask<T>(key: string, method: string, path: string, body?: unknown, retry?: string): Promise<T> {
  const response = await fetch(`${HOSTED_API}/api/v1/${path}`, {
    method, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(30_000),
    headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}), ...(retry ? { "idempotency-key": retry } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }).catch(() => { throw new Error("The service did not answer. Check your connection and try again."); });
  const answer = (await response.json().catch(() => ({}))) as T & { error?: { message: string; hint: string } };
  if (!response.ok) throw new Error(answer.error ? `${answer.error.message} ${answer.error.hint}` : "The service did not answer. Try again in a minute.");
  return answer;
}

/** Why the chosen coin or this device cannot do it, or null. */
function obstacle(): string | null {
  const { network, asset } = form.chosen();
  if (native()) return "The phone keeps your keys in its own core, which cannot sign for a later day yet. Use the console on a computer.";
  if (!network || asset !== "USDC" || !canSchedule(network.chainId, network.tokens["USDC"])) return "This works with USDC on Base, Arbitrum and Polygon. Choose one of them above.";
  if (form.usingSaved()) return "A saved key has a daily limit, which cannot watch over a later day. Use the 12 words instead.";
  return null;
}

async function sign(): Promise<void> {
  setError("");
  const button = field<HTMLButtonElement>("later-sign");
  const { data } = ctx().vault;
  let done = 0;
  let days: string[] = [];
  try {
    const why = obstacle();
    if (why) throw new Error(why);
    const plan = form.plan();
    const key = field("later-key").value.trim() || data.payoutKey || "";
    if (!KEY.test(key)) throw new Error("Paste the API key of your shop. It starts with crt_live_.");
    if (key.startsWith("crt_live_") !== (ctx().env === "mainnet")) throw new Error(ctx().env === "mainnet" ? "That is a practice key. Use a live one." : "This console is on test networks. Use a practice key.");
    if (plan.people.length > PEOPLE_AT_ONCE) throw new Error(`A payout for later can have ${PEOPLE_AT_ONCE} people. Make two lists.`);
    const every = (field<HTMLSelectElement>("later-every").value || null) as PayoutList["every"];
    const times = every ? Math.floor(Number(field("later-times").value)) : 1;
    const day = field("later-day").value;
    if (!day) throw new Error("Choose the first day.");
    if (!(times >= 1 && times <= 12)) throw new Error("Choose between 2 and 12 times.");
    days = paydays(day, every, times);
    const moments = days.map((date) => Math.floor(new Date(`${date}T${field("later-time").value || "09:00"}`).getTime() / 1000));
    if (moments[0]! * 1000 < Date.now()) throw new Error("That moment has passed. To pay now, use the button above.");
    const spender = plan.key();
    const total = formatAmount(plan.total, decimalsFor(plan.network, plan.asset));
    const when = new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(moments[0]! * 1000);
    if (!(await confirmAction("Sign for later?", `${days.length === 1 ? `One payout of ${total} USDC` : `${days.length} payouts of ${total} USDC each`} to ${plan.people.length} ${plan.people.length === 1 ? "person" : "people"} on ${plan.network.label}. The first on ${when}. You can cancel each one until its day.`, "Sign"))) return;
    button.disabled = true;
    button.textContent = "Signing...";
    const token = plan.network.tokens["USDC"]!;
    const decimals = decimalsFor(plan.network, "USDC");
    const provider = await openEvm(plan.network.rpcUrls, plan.network.chainId!);
    for (const after of moments) {
      const before = after + WINDOW_DAYS * 86_400;
      const signed = await signPayments({ key: spender, provider, token, chainId: plan.network.chainId!, payments: plan.people.map((person) => ({ to: person.to, value: parseAmountToAtomic(person.amount, decimals) ?? 0n, after, before })) });
      await ask(key, "POST", "payouts", {
        name: plan.name, network: plan.network.id, from: plan.from, at: new Date(after * 1000).toISOString(), until: new Date(before * 1000).toISOString(),
        payments: signed.map((payment, position) => ({ to: payment.to, amount: formatAtomic(BigInt(payment.value), decimals), name: plan.people[position]!.name || null, nonce: payment.nonce, signature: payment.signature })),
      }, crypto.randomUUID());
      done += 1;
      if (data.payoutKey !== key) {
        data.payoutKey = key;
        await saveNow();
      }
    }
    field("later-key").value = "";
    toast(done === 1 ? "Scheduled. We send it on its day." : `${done} payouts are scheduled.`);
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    setError(done ? `The first ${done === 1 ? "one is" : `${done} are`} scheduled, and ${days[done]} is not. ${text}` : text);
  } finally {
    button.disabled = false;
    button.textContent = "Sign and schedule";
    if (done) {
      form.wipe();
      loaded = "";
      void renderScheduled();
    }
  }
}

async function cancel(payout: Scheduled): Promise<void> {
  if (!(await confirmAction(`Cancel ${payout.name}?`, "What you signed is erased from our service, and nobody is paid.", "Cancel it"))) return;
  try {
    await ask(ctx().vault.data.payoutKey ?? "", "DELETE", `payouts/${payout.id}`);
    toast("Cancelled. Nobody will be paid.");
  } catch (error) {
    byId("later-list-error").textContent = (error as Error).message;
  }
  loaded = "";
  void renderScheduled();
}

/** Shows what the form can do now and, the first time or after a change, asks the service what is waiting. */
export async function renderScheduled(load = true): Promise<void> {
  const why = obstacle();
  byId("later-off").hidden = !why;
  byId("later-off").textContent = why ?? "";
  byId("later-form").hidden = why !== null;
  const { data } = ctx().vault;
  field("later-key").placeholder = data.payoutKey ? "Saved. Paste another to change it" : "crt_live_...";
  if (!load || !data.payoutKey || loaded === data.payoutKey) return;
  loaded = data.payoutKey;
  byId("later-list-error").textContent = "";
  try {
    const { data: list } = await ask<{ data: Scheduled[] }>(data.payoutKey, "GET", "payouts");
    byId("later-card").hidden = !list.length;
    renderTable(byId<HTMLTableElement>("later-list"), ["Day", "List", "People", "Total", "State", ""], list.map((payout) => {
      const actions = el("span", "row-actions");
      if (payout.status === "scheduled" || payout.status === "needs_funds") {
        const stop = el("button", "button button-small", "Cancel");
        stop.type = "button";
        stop.setAttribute("aria-label", `Cancel ${payout.name}`);
        stop.addEventListener("click", () => void cancel(payout));
        actions.append(stop);
      }
      const [text, className] = NAMES[payout.status];
      return [new Date(payout.at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }), payout.name, { text: String(payout.people), className: "figure" }, { text: `${payout.total} ${payout.coin}`, className: "figure" }, { text, className }, actions];
    }), "");
  } catch (error) {
    loaded = "";
    byId("later-card").hidden = false;
    byId("later-list-error").textContent = (error as Error).message;
  }
}

export function bindScheduled(given: Form): void {
  form = given;
  field<HTMLAnchorElement>("later-shop").href = `${HOSTED_SITE}/shop`;
  field("later-every").addEventListener("change", () => { byId("later-times-field").hidden = !field<HTMLSelectElement>("later-every").value; });
  field("later-sign").addEventListener("click", () => void sign());
}
