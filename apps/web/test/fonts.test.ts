import assert from "node:assert/strict";
import { globSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";

const ROOT = resolve(import.meta.dirname, "../../..");
const read = (path: string): string => readFileSync(resolve(ROOT, path), "utf8");
const css = read("apps/web/src/styles/fonts.css");

const covered = new Set(Array.from(css.matchAll(/font-family: Figtree;[\s\S]*?unicode-range: ([^;]+);/g)).flatMap(([, ranges]) =>
  (ranges ?? "").split(",").flatMap((range) => {
    const [from = 0, to = from] = range.trim().replace("U+", "").split("-").map((value) => Number.parseInt(value, 16));
    return Array.from({ length: to - from + 1 }, (_, index) => from + index);
  })));

test("every letter on the pages is in the fonts, so no word mixes two typefaces", () => {
  const files = globSync("{apps/web/*.html,apps/web/site/*.html,apps/web/site/guides/**/*.md,apps/web/languages/*.ts,apps/web/src/{api,buy,checkout,console,item,lib,request,shop,site,support,swap}/**/*.ts,packages/core/src/{i18n,summary}.ts,docs/api/*.md,docs/es/*.md,docs/legal/*.md,docs/OPEN-SOURCE.md}", { cwd: ROOT });
  assert.ok(files.length > 60, String(files.length));
  const missing = files.flatMap((file) => [...new Set(read(file))].filter((letter) => letter.codePointAt(0)! > 0x7e && !covered.has(letter.codePointAt(0)!)).map((letter) => `${file}: U+${letter.codePointAt(0)!.toString(16)}`));
  assert.deepEqual(missing, []);
});

test("the fonts a first visit downloads stay small", () => {
  const first = ["gabarito", "figtree", "jetbrains-mono"].map((name) => statSync(resolve(ROOT, `apps/web/src/fonts/${name}.woff2`)).size);
  assert.ok(first.reduce((sum, size) => sum + size, 0) < 48_000, String(first));
});
