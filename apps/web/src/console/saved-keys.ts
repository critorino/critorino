import { takeSpendingKeys, type FamilyToSave, type SavedSpendingKeys } from "@critorino/chains/saved";
import type { ChainKind } from "@critorino/chains/types";
import { afterWrong, dayOf, leftToday, openKeys, parseSealedKeys, sealKeys, type SealedKeys, type Tries } from "@critorino/core/spending";

import { byId, toast, typedAmount } from "../lib/dom.ts";
import { native, nativeSavedKeys, NotApproved, saveKeysOnPhone } from "../lib/native.ts";
import { el } from "../lib/table.ts";
import { ctx, saveNow } from "./context.ts";
import { closeOnBackdrop, confirmAction } from "./dialogs.ts";
import { addressesFor } from "./scan.ts";

/* Spending keys kept on this device. On the phone its secure hardware keeps them (SavedKeys.java) and this file only shows
   what is there. On a computer they are sealed here with a password of their own. */

const STORE = "critorino.spend.v1";
const TRIES = "critorino.spend.tries.v1";
/** Monero is not here: this software reads it and does not send it. */
const LABELS: Record<Exclude<ChainKind, "MONERO">, string> = { EVM: "Ethereum, Base, Arbitrum, Polygon and BNB Smart Chain", TRON: "TRON", BITCOIN: "Bitcoin", SOLANA: "Solana" };

/** Whoever opens a console on another computer types into a page that computer sends, so keys are kept only on the person's own. */
const onThisComputer = (): boolean => ["localhost", "127.0.0.1", "[::1]", "critorino.localhost"].includes(window.location.hostname);

export interface SavedState {
  possible: boolean;
  families: string[];
  mainnet: boolean;
  limit: number;
  left: number;
  /** How the person proves it is them. */
  lock: string;
}

const kept = (): SealedKeys | null => parseSealedKeys(localStorage.getItem(STORE));
const today = (): string => dayOf(new Date());

export function savedState(): SavedState {
  if (native()) return nativeSavedKeys();
  const keys = kept();
  return {
    possible: onThisComputer(), families: keys?.families ?? [], mainnet: keys?.mainnet ?? true, limit: keys?.limit ?? 0,
    left: keys ? leftToday(keys.limit, ctx().vault.data.spent, today()) : 0, lock: "password",
  };
}

export function savedCovers(kind: string): boolean {
  const state = savedState();
  return state.families.includes(kind) && state.mainnet === (ctx().env === "mainnet");
}

export function forgetSaved(): void {
  native()?.forgetKeys();
  localStorage.removeItem(STORE);
  localStorage.removeItem(TRIES);
}

export async function unlockSaved(password: string): Promise<SavedSpendingKeys> {
  const keys = kept();
  if (!keys) throw new Error("No key is saved on this computer.");
  const tries = JSON.parse(localStorage.getItem(TRIES) ?? '{"failed":0,"waitUntil":0}') as Tries;
  const wait = Math.ceil((tries.waitUntil - Date.now()) / 1000);
  if (wait > 0) throw new Error(`Too many wrong passwords. Try again in ${wait} seconds.`);
  try {
    const opened = JSON.parse(await openKeys(keys, password)) as SavedSpendingKeys;
    localStorage.removeItem(TRIES);
    return opened;
  } catch (error) {
    localStorage.setItem(TRIES, JSON.stringify(afterWrong(tries, Date.now())));
    throw error;
  }
}

export async function noteSpent(cents: number): Promise<void> {
  const { data } = ctx().vault;
  data.spent = { day: today(), cents: (data.spent?.day === today() ? data.spent.cents : 0) + cents };
  await saveNow();
}

export const dollars = (cents: number): string => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

function families(): (FamilyToSave & { label: string })[] {
  const { keys } = ctx().vault.data;
  if (!keys) return [];
  return (Object.keys(LABELS) as (keyof typeof LABELS)[]).flatMap((kind) => {
    const network = ctx().networks.find((entry) => entry.kind === kind);
    const first = network && addressesFor(keys, network, 0, 1)[0]?.address;
    return first ? [{ kind, first, label: LABELS[kind] }] : [];
  });
}

export function renderSaved(): void {
  const state = savedState();
  const has = state.families.length > 0;
  byId("saved-card").hidden = !ctx().vault.data.keys;
  byId("saved-intro").textContent = !state.possible && !has
    ? native()
      ? "This needs Android 11 or newer and a screen lock, fingerprint or face set up on the phone."
      : "This is offered only when the console runs on your own computer or phone, not when you open it from another address."
    : `Keep a key on this ${native() ? "phone" : "computer"} and approve each transfer with ${native() ? `your ${state.lock}` : "a password of its own"} instead of the 12 words. The words are never saved.`;
  const facts = byId("saved-facts");
  facts.hidden = !has;
  facts.replaceChildren(...(has ? ([
    ["Networks", state.families.map((kind) => LABELS[kind as keyof typeof LABELS] ?? kind).join(", ")],
    ["Daily limit", `${dollars(state.limit)}, with ${dollars(state.left)} left today`],
  ] as const).map(([term, value]) => {
    const row = el("div", "fact");
    row.append(el("dt", "label", term), el("dd", "", value));
    return row;
  }) : []));
  byId("saved-save").hidden = !state.possible;
  byId("saved-save").textContent = has ? "Change it" : "Save a key";
  byId("saved-forget").hidden = !has;
}

const field = (id: string): HTMLInputElement => byId<HTMLInputElement>(id);

function wipe(): void {
  byId<HTMLTextAreaElement>("saved-phrase").value = "";
  field("saved-pass-1").value = "";
  field("saved-pass-2").value = "";
}

async function save(): Promise<void> {
  const mainnet = ctx().env === "mainnet";
  const chosen = families().filter(({ kind }) => document.querySelector<HTMLInputElement>(`#saved-families input[value="${kind}"]`)?.checked);
  const limit = Math.round(Number(typedAmount("saved-limit")) * 100);
  if (!Number.isSafeInteger(limit) || limit <= 0) throw new Error("Enter the most you want to send in a day.");
  if (field("saved-pass-1").value !== field("saved-pass-2").value) throw new Error("The two passwords differ.");
  const keys = takeSpendingKeys(byId<HTMLTextAreaElement>("saved-phrase").value, chosen, mainnet);
  localStorage.setItem(STORE, JSON.stringify(await sealKeys(JSON.stringify(keys), { families: chosen.map(({ kind }) => kind), mainnet, limit }, field("saved-pass-1").value)));
  localStorage.removeItem(TRIES);
}

export function bindSaved(): void {
  const dialog = byId<HTMLDialogElement>("saved-dialog");
  const error = byId("saved-error");
  const done = byId<HTMLButtonElement>("saved-done");
  closeOnBackdrop(dialog, wipe);
  dialog.addEventListener("close", wipe);
  dialog.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => dialog.close()));
  byId("saved-save").addEventListener("click", async () => {
    if (native()) {
      try {
        await saveKeysOnPhone({ mainnet: ctx().env === "mainnet", families: families() });
        toast("The key is saved on this phone.");
      } catch (problem) {
        if (!(problem instanceof NotApproved)) toast(problem instanceof Error ? problem.message : String(problem));
      }
      return renderSaved();
    }
    error.textContent = "";
    byId("saved-families").replaceChildren(...families().map(({ kind, label }) => {
      const line = el("label", "check");
      const box = document.createElement("input");
      box.type = "checkbox";
      box.value = kind;
      box.checked = true;
      line.append(box, el("span", "", label));
      return line;
    }));
    dialog.showModal();
  });
  byId("saved-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    done.disabled = true;
    done.textContent = "Sealing the key...";
    try {
      await save();
      dialog.close();
      renderSaved();
      toast("The key is saved on this computer.");
    } catch (problem) {
      error.textContent = problem instanceof Error ? problem.message : String(problem);
    } finally {
      done.disabled = false;
      done.textContent = "Save the key";
    }
  });
  byId("saved-forget").addEventListener("click", async () => {
    if (!(await confirmAction("Delete the saved key", "Your money is not affected. To send, you will type the 12 words again.", "Delete"))) return;
    forgetSaved();
    renderSaved();
  });
}
