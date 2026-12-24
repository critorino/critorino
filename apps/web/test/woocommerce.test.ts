import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { inflateRawSync } from "node:zlib";

import { zip } from "../../../scripts/archive.ts";
import { mo, problems, texts } from "../../../scripts/woocommerce.ts";

const spanish = JSON.parse(readFileSync(new URL("../../../integrations/woocommerce/es.json", import.meta.url), "utf8")) as Record<string, string>;

test("every text of the store plugin has its Spanish, with the same values", () => {
  assert.ok(texts().size > 55);
  assert.deepEqual(problems(texts().keys(), spanish), []);
  assert.deepEqual(problems(["Paid %s", "New"], { "Paid %s": "Pagado", Old: "Viejo" }), ["no Spanish: New", "not used any more: Old", "other values: Paid %s"]);
});

test("the store plugin mentions ID wherever it mentions cards, and never asks for a phrase", () => {
  for (const text of [...texts().keys()].filter((entry) => /card provider/i.test(entry))) assert.match(text, /\bID\b/);
  assert.ok([...texts().keys()].some((text) => text.includes("never paste a recovery phrase")));
});

test("a compiled translation can be read back", () => {
  const file = mo({ Hello: "Hola", "Año": "Year" });
  const [count, from, to] = [file.readUInt32LE(8), file.readUInt32LE(12), file.readUInt32LE(16)];
  const read = (table: number, position: number): string => file.subarray(file.readUInt32LE(table + position * 8 + 4)).subarray(0, file.readUInt32LE(table + position * 8)).toString();
  assert.equal(count, 3);
  assert.deepEqual([1, 2].map((position) => [read(from, position), read(to, position)]), [["Año", "Year"], ["Hello", "Hola"]].sort(([a], [b]) => Buffer.compare(Buffer.from(a!), Buffer.from(b!))));
});

test("a zip holds each file whole", () => {
  const file = zip([{ path: "a/b.txt", data: Buffer.from("hello ".repeat(50)) }], 1_800_000_000);
  const [packed, name] = [file.readUInt32LE(18), file.readUInt16LE(26)];
  assert.equal(file.subarray(30, 30 + name).toString(), "a/b.txt");
  assert.equal(inflateRawSync(file.subarray(30 + name, 30 + name + packed)).toString(), "hello ".repeat(50));
});
