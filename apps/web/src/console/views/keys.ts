import { byId, copyText, download, showWords, toast } from "../../lib/dom.ts";
import { moneroAddressAt, moneroFromPhrase, moneroSeed } from "@critorino/chains/monero";
import { publicKeysFromMnemonic } from "@critorino/chains/keys";
import { native, nativeMoneroSeed, nativeWallet, NotApproved } from "../../lib/native.ts";
import { setIcon } from "../../lib/icons.ts";
import { el } from "../../lib/table.ts";
import { deriveSolanaAddresses, SOLANA_MAX_COUNT } from "@critorino/chains/solana";

import { changed, ctx, refresh, saveNow } from "../context.ts";
import { confirmAction } from "../dialogs.ts";
import { bindSaved, forgetSaved, renderSaved } from "../saved-keys.ts";
import { destroyVault, exportBackup } from "../storage.ts";

export interface KeysHandlers {
  replace: () => void;
  reprotect: () => void;
}

function fact(list: HTMLElement, term: string, value: string, copy = false): void {
  const row = el("div", "fact");
  const dt = el("dt", "label", term);
  const dd = el("dd", copy ? "fact-key" : "");
  dd.append(el(copy && value ? "code" : "span", "", value || "Not watched"));
  if (copy && value) {
    const button = el("button", "button button-quiet button-icon");
    button.type = "button";
    button.setAttribute("aria-label", `Copy the ${term} key`);
    setIcon(button, "copy");
    button.addEventListener("click", async () => toast((await copyText(value)) ? "Copied." : "Copying failed."));
    dd.append(button);
  }
  row.append(dt, dd);
  list.append(row);
}

function hideMoneroWords(): void {
  byId("xmr-words").hidden = true;
  byId("xmr-words-list").replaceChildren();
}

/** Hands over the typed phrase and clears the field, or null on the phone, which asks on its own screen. */
async function withMoneroPhrase(work: (phrase: string | null) => Promise<void>): Promise<void> {
  const field = byId<HTMLTextAreaElement>("xmr-phrase");
  const error = byId("xmr-error");
  const phrase = native() ? null : field.value;
  error.textContent = "";
  hideMoneroWords();
  try {
    if (phrase !== null && !phrase.trim()) throw new Error("Type the 12 words of this wallet.");
    await work(phrase);
  } catch (problem) {
    if (!(problem instanceof NotApproved)) error.textContent = problem instanceof Error ? problem.message : String(problem);
  } finally {
    field.value = "";
  }
}

export function bindKeys(handlers: KeysHandlers): void {
  bindSaved();
  byId("keys-replace").addEventListener("click", async () => {
    if (await confirmAction("Watch a different wallet", "Balances read so far are dropped, and so is a saved key. Your payment requests stay. You will set the protection again.", "Continue")) {
      forgetSaved();
      handlers.replace();
    }
  });
  byId("protection-change").addEventListener("click", handlers.reprotect);
  byId("sol-derive").addEventListener("click", async () => {
    const phrase = byId<HTMLTextAreaElement>("sol-phrase");
    const error = byId("sol-error");
    const count = Number(byId<HTMLInputElement>("sol-count").value);
    const keys = ctx().vault.data.keys;
    try {
      if (!keys) throw new Error("Set up the console first.");
      if (!Number.isSafeInteger(count) || count < 1 || count > SOLANA_MAX_COUNT) throw new Error(`Choose from 1 to ${SOLANA_MAX_COUNT} addresses.`);
      const addresses = native()
        ? (await nativeWallet({ action: "solana", mainnet: keys.mainnet, solanaCount: count })).solAddresses
        : deriveSolanaAddresses(phrase.value, 0, count).map((entry) => entry.address);
      const known = keys.solAddresses ?? [];
      if (known.length && known[0] !== addresses[0]) throw new Error("That phrase gives different Solana addresses from the ones already watched. Use the phrase of this wallet.");
      phrase.value = "";
      error.textContent = "";
      keys.solAddresses = addresses;
      await saveNow();
      byId<HTMLDetailsElement>("sol-more").open = false;
      renderKeys();
      refresh();
      toast(`Watching ${count} Solana address${count === 1 ? "" : "es"}.`);
    } catch (problem) {
      phrase.value = "";
      error.textContent = problem instanceof Error ? problem.message : String(problem);
    }
  });
  byId("xmr-watch").addEventListener("click", () => void withMoneroPhrase(async (phrase) => {
    const { keys } = ctx().vault.data;
    if (!keys) throw new Error("Set up the console first.");
    const monero = phrase === null ? (await nativeWallet({ action: "connect", mainnet: true, solanaCount: 1 })) : { ...publicKeysFromMnemonic(phrase, { mainnet: true }), monero: moneroFromPhrase(phrase) };
    if (keys.evmXpub && monero.evmXpub !== keys.evmXpub) throw new Error("Those words belong to another wallet. Use the phrase of this one.");
    if (!monero.monero) throw new Error("This version of the app has no Monero. Update it.");
    keys.monero = monero.monero;
    await saveNow();
    renderKeys();
    changed();
    toast("Monero is watched. New payment links can include it.");
  }));
  byId("xmr-seed").addEventListener("click", () => void withMoneroPhrase(async (phrase) => {
    if (phrase === null) return void (await nativeMoneroSeed(ctx().vault.data.keys?.monero?.spend ?? ""));
    const monero = moneroFromPhrase(phrase);
    const watched = ctx().vault.data.keys?.monero;
    if (watched && watched.spend !== monero.spend) throw new Error("Those words do not open the Monero wallet watched here.");
    showWords(byId("xmr-words-list"), await moneroSeed(phrase));
    byId("xmr-words").hidden = false;
  }));
  byId("xmr-hide").addEventListener("click", hideMoneroWords);
  byId("backup-save").addEventListener("click", async () => {
    const field = byId<HTMLInputElement>("backup-pass");
    try {
      const text = await exportBackup(ctx().vault.data, field.value);
      field.value = "";
      download(text, `critorino-backup-${new Date().toISOString().slice(0, 10)}.json`, "application/json");
      toast("Backup downloaded. Keep its passphrase somewhere other than the file.");
    } catch (error) {
      toast(error instanceof Error ? error.message : String(error));
    }
  });
  byId("erase").addEventListener("click", async () => {
    if (!(await confirmAction("Erase this console", "The vault, a saved key, your payment requests and cached balances are deleted from this browser and cannot be brought back without a backup file. Funds stay where they are.", "Erase"))) return;
    forgetSaved();
    await destroyVault();
    window.location.reload();
  });
}

export function renderKeys(): void {
  renderSaved();
  const { vault } = ctx();
  const keys = vault.data.keys;
  const list = byId("key-facts");
  list.replaceChildren();
  fact(list, "Network", keys ? (keys.mainnet ? "Mainnet" : "Testnet") : "");
  fact(list, "EVM", keys?.evmXpub ?? "", true);
  fact(list, "TRON", keys?.tronXpub ?? "", true);
  fact(list, "Bitcoin", keys?.btcXpub ?? "", true);
  const solana = keys?.solAddresses?.length ?? 0;
  fact(list, "Solana", solana ? `${solana} address${solana === 1 ? "" : "es"}` : "");
  byId("sol-more").hidden = !keys;
  fact(list, "Monero", keys?.monero ? moneroAddressAt(keys.monero, 0, true) : "", true);
  byId("xmr-more").hidden = !keys?.mainnet;
  byId("xmr-watch").hidden = Boolean(keys?.monero);
  byId("xmr-about").textContent = keys?.monero
    ? "This console sees the Monero payments of your links and cannot send Monero. To spend it, open the same wallet in a Monero app with its 25 words, which come from your 12."
    : "Monero hides payments from everyone but the receiver, so this console needs a view key to see yours. It comes from your 12 words. It can see what arrives and cannot spend it.";
  fact(list, "First address for payments", keys ? String(keys.firstIndex) : "");
  byId("protection-now").textContent = vault.protection === "passphrase"
    ? "Encrypted with your passphrase. It is asked each time the console opens."
    : "Encrypted with a key this browser keeps. It opens without asking, so anyone using this browser profile can see it.";
}
