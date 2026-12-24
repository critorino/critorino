import { byId, copyText, typedAmount } from "../lib/dom.ts";
import { mountIcons } from "../lib/icons.ts";
import { ApiFailure, ask, newKey } from "../lib/hosted-api.ts";

interface Payment {
  id: string;
  status: string;
  checkoutUrl: string | null;
  expiresAt: string;
  rails: { network: string; coin: string; amountDue: string }[];
}

const POLL_MS = 15_000;
const FINAL = new Set(["paid", "overpaid", "underpaid", "expired", "late", "cancelled"]);
const PLACEHOLDERS: Record<string, string> = { TRON: "T...", BITCOIN: "bc1... or tb1...", SOLANA: "A Solana address" };
const input = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);

let key = "";
let timer = 0;

const explain = (error: unknown): string => (error instanceof ApiFailure ? error.full : "Something went wrong. Try again.");

async function getKey(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const button = byId<HTMLButtonElement>("key-submit");
  const note = byId("key-note");
  const mode = document.querySelector<HTMLInputElement>('input[name="mode"]:checked')?.value ?? "test";
  button.disabled = true;
  note.textContent = "Solving the puzzle...";
  try {
    key = await newKey(mode === "live" ? "live" : "test", input("key-label").value.trim());
    byId("key-value").textContent = key;
    byId("key-result").hidden = false;
    byId<HTMLButtonElement>("pay-submit").disabled = false;
    document.querySelectorAll("[data-key]").forEach((element) => { element.textContent = key; });
    note.textContent = mode === "test" ? "This key works on test networks only." : "This key takes real payments.";
    button.textContent = "Get another key";
    input("pay-address").focus();
  } catch (error) {
    note.textContent = explain(error);
  } finally {
    button.disabled = false;
  }
}

function show(payment: Payment): void {
  const rail = payment.rails[0];
  byId("pay-result").hidden = false;
  byId("pay-status").textContent = payment.status;
  byId("pay-status").className = payment.status === "paid" || payment.status === "overpaid" ? "tag tag-paid" : "tag tag-live";
  byId("pay-due").textContent = rail ? `${rail.amountDue} ${rail.coin}` : "";
  byId("pay-id").textContent = `${payment.id}, open until ${new Date(payment.expiresAt).toLocaleTimeString()}`;
  const open = byId<HTMLAnchorElement>("pay-open");
  open.hidden = !payment.checkoutUrl;
  if (payment.checkoutUrl) open.href = payment.checkoutUrl;
}

async function follow(id: string): Promise<void> {
  try {
    const payment = await ask<Payment>(`payments/${id}`, { token: key });
    show(payment);
    if (FINAL.has(payment.status)) return;
  } catch {
    byId("pay-status").textContent = "checking again";
  }
  timer = window.setTimeout(() => void follow(id), POLL_MS);
}

async function pay(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const button = byId<HTMLButtonElement>("pay-submit");
  const problem = byId("pay-error");
  const [network, coin] = byId<HTMLSelectElement>("pay-rail").value.split(":");
  const address = input("pay-address").value.trim();
  problem.textContent = "";
  if (!address) {
    problem.textContent = "Paste an address you control on that network.";
    return;
  }
  button.disabled = true;
  window.clearTimeout(timer);
  try {
    const reference = `TRY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;
    const payment = await ask<Payment>("payments", { method: "POST", token: key, retry: reference, body: { reference, amount: typedAmount("pay-amount"), accept: [{ network, coin, address }] } });
    show(payment);
    timer = window.setTimeout(() => void follow(payment.id), POLL_MS);
  } catch (error) {
    problem.textContent = explain(error);
  } finally {
    button.disabled = false;
  }
}

function bindTabs(): void {
  const tabs = Array.from(document.querySelectorAll<HTMLButtonElement>('.api-tabs [role="tab"]'));
  const choose = (chosen: HTMLButtonElement): void => {
    for (const tab of tabs) {
      const selected = tab === chosen;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
      byId(tab.getAttribute("aria-controls") ?? "").hidden = !selected;
    }
  };
  tabs.forEach((tab, index) => {
    tab.addEventListener("click", () => choose(tab));
    tab.addEventListener("keydown", (event) => {
      const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
      const next = step ? tabs[(index + step + tabs.length) % tabs.length] : undefined;
      if (!next) return;
      event.preventDefault();
      choose(next);
      next.focus();
    });
  });
}

function bindCopy(id: string, text: () => string): void {
  const button = byId<HTMLButtonElement>(id);
  button.addEventListener("click", async () => {
    button.lastChild!.textContent = (await copyText(text())) ? "Copied" : "Select and copy";
    window.setTimeout(() => { button.lastChild!.textContent = "Copy"; }, 1600);
  });
}

mountIcons();
bindTabs();
bindCopy("key-copy", () => key);
bindCopy("code-copy", () => document.querySelector('.api-code pre:not([hidden])')?.textContent?.trim() ?? "");
byId<HTMLFormElement>("key-form").addEventListener("submit", (event) => void getKey(event));
byId<HTMLFormElement>("pay-form").addEventListener("submit", (event) => void pay(event));
input("pay-address").addEventListener("input", () => {
  const address = input("pay-address").value.trim();
  document.querySelectorAll("[data-address]").forEach((element) => { element.textContent = /^0x[0-9a-fA-F]{40}$/.test(address) ? address : "0xYourAddress"; });
});
byId("pay-rail").addEventListener("change", () => {
  input("pay-address").placeholder = PLACEHOLDERS[byId<HTMLSelectElement>("pay-rail").value.split(":")[0] ?? ""] ?? "0x...";
});
