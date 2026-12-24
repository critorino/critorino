import { spendingKeyAt, type SpendingKey } from "@critorino/chains/keys";
import { savedKeyAt, type SavedSpendingKeys } from "@critorino/chains/saved";
import { solanaKeyAt } from "@critorino/chains/solana";
import type { Network } from "@critorino/core/networks";

import { byId } from "../lib/dom.ts";
import { native, nativeSigner } from "../lib/native.ts";
import { ctx } from "./context.ts";
import { dollars, savedCovers, savedState, unlockSaved } from "./saved-keys.ts";
import { addressesFor } from "./scan.ts";

/* How a form signs: the phone's own screen, the key saved on this computer, or the 12 words. A form has the fields
   <name>-phrase-field, <name>-phrase, <name>-pass-field, <name>-pass, <name>-pass-note and <name>-words. */

export interface Signing {
  usingSaved(): boolean;
  /** Shows the one way to sign that applies now. */
  arrange(): void;
  /** Opens the saved key when it is needed. */
  unlock(onWait: () => void): Promise<void>;
  /** The key of one of the wallet's own addresses, checked against the address that is watched. */
  keyAt(network: Network, index: number): SpendingKey;
  /** Forgets everything typed or opened. */
  wipe(): void;
  /** Back to the saved key, if there is one. */
  reset(): void;
}

export const NOT_THIS_WALLET = "This recovery phrase does not belong to the watched wallet. Nothing was signed.";

/** `kind` is the network family being signed for, or null when the form signs with something else. */
export function signingFields(name: string, kind: () => string | null, onChange: () => void): Signing {
  const phrase = byId<HTMLTextAreaElement>(`${name}-phrase`);
  const password = byId<HTMLInputElement>(`${name}-pass`);
  let opened: SavedSpendingKeys | null = null;
  let words = false;

  const usingSaved = (): boolean => !native() && !words && kind() !== null && savedCovers(kind() ?? "");
  const wipe = (): void => {
    opened = null;
    password.value = "";
    phrase.value = "";
  };
  const arrange = (): void => {
    const saved = usingSaved();
    byId(`${name}-phrase-field`).hidden = kind() === null || native() !== null || saved;
    byId(`${name}-pass-field`).hidden = !saved;
    byId(`${name}-words`).hidden = !saved;
    if (saved) byId(`${name}-pass-note`).textContent = `Opens the key saved on this computer. ${dollars(savedState().left)} of today's limit is left.`;
  };

  phrase.addEventListener("input", onChange);
  password.addEventListener("input", onChange);
  byId(`${name}-words`).addEventListener("click", () => {
    words = true;
    wipe();
    arrange();
    onChange();
    phrase.focus();
  });

  return {
    usingSaved,
    arrange,
    wipe,
    reset() {
      words = false;
      wipe();
    },
    async unlock(onWait) {
      if (!usingSaved() || opened) return;
      if (!password.value) throw new Error("Enter the password for sending.");
      onWait();
      opened = await unlockSaved(password.value);
    },
    keyAt(network, index) {
      const watched = ctx().vault.data.keys;
      const address = watched && addressesFor(watched, network, index, 1)[0]?.address;
      if (!address) throw new Error(`Address ${index} is not watched on ${network.label}.`);
      if (native()) return { index, address, privateKey: "", signer: nativeSigner };
      if (usingSaved() && !opened) throw new Error("Enter the password for sending.");
      if (!usingSaved() && !phrase.value.trim()) throw new Error("Enter the recovery phrase to sign.");
      const key = usingSaved() && opened ? savedKeyAt(opened, network.kind, index)
        : network.kind === "SOLANA" ? solanaKeyAt(phrase.value, index)
        : spendingKeyAt(phrase.value, network.kind, index, { mainnet: ctx().env === "mainnet" });
      if (key.address.toLowerCase() !== address.toLowerCase()) throw new Error(NOT_THIS_WALLET);
      return key;
    },
  };
}
