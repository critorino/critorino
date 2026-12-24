// Drives the Windows app: a request, the tray, the notification and the end. Run: node desktop.mjs <Critorino.exe>
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { chromium } from "@playwright/test";

import { USDC_BASE, World } from "./world.ts";

const SHOP = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const data = mkdtempSync(join(tmpdir(), "critorino-desktop-"));
const asked = [];
const site = createServer((request, response) => { asked.push(request.url); response.writeHead(200, { "content-type": "application/json" }).end('{"version":"9.9.9","safeFrom":"0.1.0"}'); });
await new Promise((resolve) => site.listen(0, "127.0.0.1", resolve));
const updates = `http://127.0.0.1:${site.address().port}`;
const app = spawn(process.argv[2], [], { env: { ...process.env, CRITORINO_DATA: data, CRITORINO_UPDATES: updates, WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: "--remote-debugging-port=9445" }, stdio: "ignore" });
let ended = null;
app.on("exit", (code) => { ended = code; });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const until = async (what, check, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) if (await check()) return console.log(`ok    ${what}`);
  console.log(`FAIL  ${what}`);
  process.exitCode = 1;
};
const powershell = (script) => execFileSync("powershell", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim();

let browser;
await until("the app opens its window", async () => { try { browser = await chromium.connectOverCDP("http://127.0.0.1:9445"); return browser.contexts()[0]?.pages().length > 0; } catch { return false; } });
const context = browser.contexts()[0];
const world = new World();
await world.install(context);
const page = context.pages()[0];
await page.reload();
await until("the first screen offers the three tools", async () => (await page.locator(".home-tool:visible").count()) === 3);
const notice = async () => (await page.locator(".update:visible").textContent())?.includes("Version 9.9.9 is out");
await until("it says that a new version is out", notice);
const before = asked.length;
await page.reload();
await until("and says it again when it opens", notice);
console.log(asked.length === before && asked.every((path) => path === "/downloads.json") ? "ok    without asking the site again that day" : `FAIL  it asked ${asked.length} times: ${asked}`);
await page.locator(".update:visible").getByRole("button", { name: "Not now" }).click();
const ports = powershell(`@(Get-NetTCPConnection -State Listen -OwningProcess ${app.pid} -ErrorAction SilentlyContinue).Count`);
console.log(ports === "0" ? "ok    no port is open" : `FAIL  ${ports} ports are open`);
await page.getByRole("link", { name: /Request a payment/ }).click();
await page.locator("#req-name").fill("Ana");
await page.locator(".wallet-input input").fill(SHOP);
await page.locator("#req-amount").fill("45");
await page.locator("#req-amount").press("Enter");
await page.locator("#link-result").waitFor();
console.log((await page.locator("#result-url").textContent()).startsWith("https://critorino.com/pay#") ? "ok    the link opens on the public site" : "FAIL  link address");
const [file] = await Promise.all([page.waitForEvent("download").catch(() => null), (async () => { await page.getByText("Share", { exact: true }).click(); await page.locator("#share-pdf").click(); })()]);
console.log(file ? "ok    the PDF is saved" : "note  the PDF download was not announced");
await until("a second page waits for the payment", async () => context.pages().some((other) => other.url().endsWith("/watch")));
await sleep(3000);
powershell(`(Get-Process -Id ${app.pid}).CloseMainWindow()`);
await sleep(1500);
console.log(ended === null ? "ok    closing the window keeps it waiting" : "FAIL  the app ended while waiting");
world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
await until("it ends by itself once paid", async () => ended !== null, 150_000);
if (ended === null) app.kill();
console.log("unknown requests:", world.unknown);
process.exit();
