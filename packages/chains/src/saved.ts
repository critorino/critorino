import { HDNodeWallet } from "ethers";

import { KeyError, spendingKeyBelow, spendingNode, type SpendingKey } from "./keys.ts";
import { solanaBranch, solanaKeyBelow } from "./solana.ts";
import type { ChainKind } from "./types.ts";

/** One key per network family, taken below a hardened step: it reaches neither the recovery phrase nor the other families. */
export interface SavedSpendingKeys {
  mainnet: boolean;
  keys: Partial<Record<ChainKind, string>>;
}

export interface FamilyToSave {
  kind: ChainKind;
  /** The first address the console watches in it, so a wrong phrase is caught before anything is saved. */
  first: string;
}

export function takeSpendingKeys(phrase: string, families: readonly FamilyToSave[], mainnet: boolean): SavedSpendingKeys {
  if (!families.length) throw new KeyError("Choose at least one network to save a key for.");
  const saved: SavedSpendingKeys = { mainnet, keys: {} };
  for (const { kind, first } of families) {
    saved.keys[kind] = kind === "SOLANA" ? solanaBranch(phrase) : spendingNode(phrase, kind, mainnet).extendedKey;
    if (savedKeyAt(saved, kind, 0).address !== first) throw new KeyError("This recovery phrase does not belong to the watched wallet. Nothing was saved.");
  }
  return saved;
}

export function savedKeyAt(saved: SavedSpendingKeys, kind: ChainKind, index: number): SpendingKey {
  const key = saved.keys[kind];
  if (!key) throw new KeyError("No key is saved for this network. Use the recovery phrase.");
  if (kind === "SOLANA") return solanaKeyBelow(key, index);
  const node = HDNodeWallet.fromExtendedKey(key);
  if (!(node instanceof HDNodeWallet)) throw new KeyError("The saved key could not be read. Delete it and save it again.");
  return spendingKeyBelow(node, kind, index, saved.mainnet);
}
