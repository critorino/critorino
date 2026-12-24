import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { dictionaryEntries } from "@critorino/core/i18n";

/* The checkout speaks the customer's language from one dictionary, which every customer downloads: nothing may be missing
   from it, and nothing may be left over. */

const ROOT = join(import.meta.dirname, "../../..");
const SKIPPED = new Set(["node_modules", "test", "languages"]);
const spanish = new Map(dictionaryEntries("es"));

function sources(folder: string): string[] {
  return readdirSync(join(ROOT, folder)).flatMap((name) => {
    if (SKIPPED.has(name) || name.startsWith("dist")) return [];
    const path = `${folder}/${name}`;
    if (statSync(join(ROOT, path)).isDirectory()) return sources(path);
    return /\.(?:ts|html)$/.test(name) && name !== "i18n.ts" ? [readFileSync(join(ROOT, path), "utf8")] : [];
  });
}

const plain = (text: string): string => text.replace(/\\"/g, "\"").replace(/&amp;/g, "&");

test("everything the checkout says has its Spanish", () => {
  const said = new Set<string>();
  const page = readFileSync(join(ROOT, "apps/web/pay.html"), "utf8");
  for (const [, text = ""] of page.matchAll(/data-t>([^<]+)</g)) said.add(plain(text.trim()));
  for (const [, text = ""] of page.matchAll(/data-t-label="([^"]+)"/g)) said.add(plain(text));
  for (const code of sources("apps/web/src/checkout")) {
    for (const [, text = ""] of code.matchAll(/(?:\b(?:t|f)|new WalletError|body|title)(?:\(|: )(?:[^"()]*\? )?"((?:[^"\\]|\\.)+)"/g)) said.add(plain(text));
  }
  assert.ok(said.size > 120, `only ${said.size} texts found`);
  assert.deepEqual([...said].filter((text) => !spanish.has(text)), []);
});

test("no translation is left over from a text that is gone", () => {
  const code = plain([...sources("apps/web"), ...sources("packages")].join("\n"));
  // Named after each stablecoin when it is shown.
  const built = /^(?:USD Coin|Tether), stablecoin$/;
  assert.deepEqual([...spanish.keys()].filter((text) => !built.test(text) && !code.includes(text)), []);
});
