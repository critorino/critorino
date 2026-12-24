import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const WEB = fileURLToPath(new URL("../../apps/web/", import.meta.url));
const ROUTES = `${WEB}dist-site/_routes.json`;

test("the Worker that serves the site answers every address that needs more than a file", { skip: existsSync(ROUTES) ? false : "build first: npm run build:site" }, () => {
  const config = JSON.parse(readFileSync(`${WEB}site.jsonc`, "utf8").replace(/^\s*\/\/.*$/gm, "")) as { assets: { run_worker_first: string[] } };
  const covers = (rule: string, address: string): boolean => (rule.endsWith("*") ? address.startsWith(rule.slice(0, -1)) : rule === address);
  const { include } = JSON.parse(readFileSync(ROUTES, "utf8")) as { include: string[] };
  assert.deepEqual(include.filter((address) => !config.assets.run_worker_first.some((rule) => covers(rule, address))), []);
});
