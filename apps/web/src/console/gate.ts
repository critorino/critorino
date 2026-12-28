import { moneroFromPhrase, moneroFromViewKey } from "@critorino/chains/monero";
import { bitcoinKeyNetwork, deriveAddresses, generateMnemonic, isValidMnemonic, publicKeysFromMnemonic } from "@critorino/chains/keys";
import { SOLANA_DEFAULT_COUNT, deriveSolanaAddresses, solanaAddressList } from "@critorino/chains/solana";
import { passphraseProblem, type Protection } from "@critorino/core/vault";

import { byId, showWords } from "../lib/dom.ts";
import { bindHome, showHome } from "./home.ts";
import { native, nativeWallet, NotApproved, type NativeKeys } from "../lib/native.ts";
import {
  createVault,
  emptyVault,
  openWithDevice,
  openWithPassphrase,
  readBackup,
  storedVault,
  type OpenVault,
  type VaultData,
  type WatchKeys,
} from "./storage.ts";

type Step = "loading" | "start" | "create" | "connect" | "restore" | "protect" | "unlock" | "elsewhere";

let pending: VaultData | null = null;
let createNet: "mainnet" | "testnet" = "mainnet";
let phrase = "";
let onOpen: (vault: OpenVault) => void = () => {};

function show(step: Step): void {
  document.querySelectorAll<HTMLElement>(".gate-step").forEach((section) => { section.hidden = section.dataset["step"] !== step; });
  byId("gate-card").dataset["at"] = step;
  if (step === "start") showHome();
  window.scrollTo(0, 0);
  byId("gate").querySelector<HTMLElement>(`[data-step="${step}"] input, [data-step="${step}"] textarea`)?.focus();
}

function setError(id: string, message: string, busy = false): void {
  const slot = byId(id);
  slot.textContent = message;
  slot.classList.toggle("is-busy", busy);
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function renderPhrase(): void {
  phrase = generateMnemonic(12);
  showWords(byId("create-phrase"), phrase.split(" "));
  byId<HTMLInputElement>("create-confirm").checked = false;
  byId<HTMLButtonElement>("create-done").disabled = true;
}

function wipePhrase(): void {
  phrase = "";
  byId("create-phrase").replaceChildren();
  byId<HTMLTextAreaElement>("connect-phrase").value = "";
}

function solanaFromPhrase(text: string): string[] {
  return deriveSolanaAddresses(text, 0, SOLANA_DEFAULT_COUNT).map((entry) => entry.address);
}

function keysFromForm(): WatchKeys {
  const testnet = byId<HTMLInputElement>("connect-testnet").checked;
  const firstIndex = Number(byId<HTMLInputElement>("connect-first").value);
  if (!Number.isSafeInteger(firstIndex) || firstIndex < 0) throw new Error("The first address for payments must be a whole number.");
  const usingPhrase = document.querySelector('[data-connect-mode="phrase"]')?.getAttribute("aria-pressed") === "true";
  if (usingPhrase) {
    const text = byId<HTMLTextAreaElement>("connect-phrase").value;
    if (!isValidMnemonic(text)) throw new Error("That recovery phrase is not valid. Check the words and their order.");
    const keys = publicKeysFromMnemonic(text, { mainnet: !testnet });
    return { ...keys, solAddresses: solanaFromPhrase(text), ...(testnet ? {} : { monero: moneroFromPhrase(text) }), firstIndex, addedAt: Date.now() };
  }
  const read = (id: string): string => byId<HTMLInputElement>(id).value.trim();
  const evmXpub = read("connect-evm");
  const tronXpub = read("connect-tron");
  const btcXpub = read("connect-btc");
  const solAddresses = solanaAddressList(byId<HTMLTextAreaElement>("connect-sol").value);
  const [moneroAddress, moneroView] = [read("connect-xmr"), read("connect-xmr-view")];
  if (Boolean(moneroAddress) !== Boolean(moneroView)) throw new Error("Monero needs both the wallet's main address and its private view key.");
  if (moneroAddress && testnet) throw new Error("Monero works on the real network only. Leave it empty for a testnet wallet.");
  const monero = moneroAddress ? moneroFromViewKey(moneroAddress, moneroView, true) : null;
  if (!evmXpub && !tronXpub && !btcXpub && !solAddresses.length && !monero) throw new Error("Paste at least one public key, or your Solana or Monero address.");
  if (evmXpub) deriveAddresses("EVM", evmXpub, 0, 1);
  if (tronXpub) deriveAddresses("TRON", tronXpub, 0, 1);
  if (btcXpub && bitcoinKeyNetwork(btcXpub) === testnet) {
    throw new Error(testnet ? "That Bitcoin key is a mainnet key, but Testnet is ticked." : "That Bitcoin key is a testnet key. Tick Testnet wallet, or paste a mainnet key.");
  }
  return { evmXpub, tronXpub, btcXpub, solAddresses, ...(monero ? { monero } : {}), mainnet: !testnet, firstIndex, addedAt: Date.now() };
}

function continueWith(data: VaultData): void {
  pending = data;
  setError("protect-error", "");
  show("protect");
}

function protection(): Protection {
  return byId("gate").querySelector<HTMLInputElement>('input[name="protection"]:checked')?.value === "device" ? "device" : "passphrase";
}

async function finishProtect(): Promise<void> {
  if (!pending) {
    show("start");
    return;
  }
  const mode = protection();
  const first = byId<HTMLInputElement>("protect-1").value;
  if (mode === "passphrase") {
    const problem = passphraseProblem(first);
    if (problem) return setError("protect-error", problem);
    if (first !== byId<HTMLInputElement>("protect-2").value) return setError("protect-error", "The two passphrases differ.");
  }
  setError("protect-error", "Encrypting...", true);
  try {
    const open = await createVault(pending, mode, first);
    pending = null;
    byId<HTMLInputElement>("protect-1").value = "";
    byId<HTMLInputElement>("protect-2").value = "";
    setError("protect-error", "");
    onOpen(open);
  } catch (error) {
    setError("protect-error", message(error));
  }
}

async function walletOnPhone(action: "create" | "connect", mainnet: boolean, firstIndex: number, errorId: string): Promise<void> {
  setError(errorId, "");
  try {
    const keys: NativeKeys = await nativeWallet({ action, mainnet, solanaCount: SOLANA_DEFAULT_COUNT });
    continueWith({ ...(action === "connect" ? pending ?? emptyVault() : emptyVault()), keys: { ...keys, firstIndex, addedAt: Date.now() } });
  } catch (error) {
    if (!(error instanceof NotApproved)) setError(errorId, message(error));
  }
}

function useNativeScreens(): void {
  document.querySelectorAll<HTMLElement>("[data-native-only]").forEach((node) => { node.hidden = false; });
  for (const id of ["connect-phrase", "sol-phrase", "xmr-phrase"]) byId(id).closest<HTMLElement>(".field")!.hidden = true;
}

function bind(): void {
  if (native()) useNativeScreens();
  byId("gate").querySelectorAll<HTMLButtonElement>("[data-go]").forEach((button) => {
    button.addEventListener("click", () => {
      const step = button.dataset["go"] as Step;
      wipePhrase();
      if (step === "create" && native()) {
        void walletOnPhone("create", true, 2, "start-error");
        return;
      }
      if (step === "create") renderPhrase();
      show(step);
    });
  });
  byId("gate").querySelectorAll<HTMLButtonElement>("[data-create-net]").forEach((button) => {
    button.addEventListener("click", () => {
      createNet = button.dataset["createNet"] === "testnet" ? "testnet" : "mainnet";
      byId("gate").querySelectorAll("[data-create-net]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
    });
  });
  byId("create-new").addEventListener("click", renderPhrase);
  byId<HTMLInputElement>("create-confirm").addEventListener("change", (event) => {
    byId<HTMLButtonElement>("create-done").disabled = !(event.target as HTMLInputElement).checked;
  });
  byId("create-done").addEventListener("click", () => {
    const keys = publicKeysFromMnemonic(phrase, { mainnet: createNet === "mainnet" });
    const solAddresses = solanaFromPhrase(phrase);
    const monero = createNet === "mainnet" ? { monero: moneroFromPhrase(phrase) } : {};
    wipePhrase();
    continueWith({ ...emptyVault(), keys: { ...keys, solAddresses, ...monero, firstIndex: 2, addedAt: Date.now() } });
  });

  byId("gate").querySelectorAll<HTMLButtonElement>("[data-connect-mode]").forEach((button) => {
    button.addEventListener("click", () => {
      byId("gate").querySelectorAll("[data-connect-mode]").forEach((other) => other.setAttribute("aria-pressed", String(other === button)));
      byId("gate").querySelectorAll<HTMLElement>("[data-connect-panel]").forEach((panel) => { panel.hidden = panel.dataset["connectPanel"] !== button.dataset["connectMode"]; });
    });
  });
  byId("connect-done").addEventListener("click", () => {
    const usingPhrase = document.querySelector('[data-connect-mode="phrase"]')?.getAttribute("aria-pressed") === "true";
    if (native() && usingPhrase) {
      void walletOnPhone("connect", !byId<HTMLInputElement>("connect-testnet").checked, Math.max(0, Math.trunc(Number(byId<HTMLInputElement>("connect-first").value)) || 0), "connect-error");
      return;
    }
    try {
      const keys = keysFromForm();
      wipePhrase();
      setError("connect-error", "");
      continueWith({ ...(pending ?? emptyVault()), keys });
    } catch (error) {
      setError("connect-error", message(error));
    }
  });

  byId("restore-done").addEventListener("click", async () => {
    const file = byId<HTMLInputElement>("restore-file").files?.[0];
    if (!file) return setError("restore-error", "Choose the backup file.");
    setError("restore-error", "Decrypting...", true);
    try {
      const data = await readBackup(await file.text(), byId<HTMLInputElement>("restore-pass").value);
      byId<HTMLInputElement>("restore-pass").value = "";
      setError("restore-error", "");
      continueWith(data);
    } catch (error) {
      setError("restore-error", message(error));
    }
  });

  byId("gate").querySelectorAll<HTMLInputElement>('input[name="protection"]').forEach((input) => {
    input.addEventListener("change", () => { byId("protect-pass").hidden = protection() === "device"; });
  });
  byId("protect-done").addEventListener("click", () => void finishProtect());

  byId<HTMLFormElement>("unlock-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const field = byId<HTMLInputElement>("unlock-pass");
    setError("unlock-error", "Unlocking...", true);
    try {
      const open = await openWithPassphrase(field.value);
      field.value = "";
      setError("unlock-error", "");
      onOpen(open);
    } catch (error) {
      setError("unlock-error", message(error));
    }
  });
  byId("unlock-reset").addEventListener("click", () => show("start"));
  byId("elsewhere-here").addEventListener("click", () => void openGate());
}

export function startGate(handler: (vault: OpenVault) => void): void {
  onOpen = handler;
  bind();
  void bindHome();
  void openGate();
}

export async function openGate(): Promise<void> {
  byId("gate").hidden = false;
  let vault = null;
  try {
    vault = storedVault();
  } catch {
    vault = null;
  }
  if (!vault) {
    show("start");
    return;
  }
  if (vault.protection === "passphrase") {
    show("unlock");
    return;
  }
  show("loading");
  try {
    onOpen(await openWithDevice());
  } catch (error) {
    show("start");
    byId("vault-notice").hidden = false;
    byId("vault-problem").textContent = message(error);
  }
}

/** Another tab has the console. It stays closed here until the person says otherwise, or the two would take it from each other. */
export function openElsewhere(sending: boolean): void {
  byId("gate").hidden = false;
  byId("elsewhere-text").textContent = sending
    ? "It is sending money there, and has to write down what was paid. When that ends, open it here."
    : "It works in one tab at a time, so that two never write over each other's payment requests.";
  show("elsewhere");
}

export function connectInto(data: VaultData): void {
  byId("gate").hidden = false;
  pending = data;
  show("connect");
}

export function protectInto(data: VaultData): void {
  byId("gate").hidden = false;
  continueWith(data);
}
