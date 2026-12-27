import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (path: string): string => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

test("the guide shows the first payment exactly as the files that run it", () => {
  const blocks = [...read("docs/api/HOSTED.md").matchAll(/^```(?:ts|python)\n([\s\S]*?)^```/gm)].map(([, code]) => code);
  for (const file of ["first-payment.ts", "first_payment.py"]) assert.ok(blocks.includes(read(`examples/${file}`)), file);
});
