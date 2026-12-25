// The Android app from a request to its notification, with the app in the background. Needs a build made with --dev and an
// emulator or a phone with USB debugging. Run: node phone.mjs
import { APP, adb, check, openApp, sleep, until } from "./android.mjs";
import { USDC_BASE } from "./world.ts";

const SHOP = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const notices = () => adb("shell", "dumpsys", "notification", "--noredact").split("\n").filter((line) => /android\.(title|text)=/.test(line)).join("\n");

const { page, world } = await openApp();
world.newest = { version: "9.9.9", safeFrom: "0.1.0" };
// Before the test was attached, the app may have had the real site's answer, which it keeps for a day.
await page.evaluate(() => localStorage.removeItem("critorino.latest.v1"));
await page.reload();
await until("the copy from our site says that a new version is out", async () => (await page.locator(".update:visible").textContent())?.includes("Version 9.9.9 is out"));
await page.locator(".update:visible").getByRole("button", { name: "Not now" }).click();
await page.evaluate(() => document.getElementById("confirm-dialog").showModal());
adb("shell", "input", "keyevent", "KEYCODE_BACK");
await until("Back closes a window that is open, and stays in the app", async () => (await page.locator("dialog[open]").count()) === 0 && page.url().endsWith("/"));
await until("with the services on, the first screen offers the three tools", async () => (await page.locator(".home-tool:visible").count()) === 3);
await page.getByRole("link", { name: /Request a payment/ }).click();
await page.locator("#req-name").fill("Ana");
await page.locator(".wallet-input input").fill(SHOP);
await page.locator("#req-amount").fill("45");
await page.locator("#req-amount").press("Enter");
await page.locator("#link-result").waitFor();
check("the link opens on the public site", (await page.locator("#result-url").textContent()).startsWith("https://critorino.com/pay#"));
for (const [path, heading] of [["/buy", "Buy"], ["/swap", "Swap"]]) {
  await page.goto(new URL(path, page.url()).href);
  check(`${path} opens`, (await page.locator("h1").first().textContent())?.includes(heading));
}
adb("shell", "input", "keyevent", "KEYCODE_BACK");
await until("Back goes to the page before", () => new URL(page.url()).pathname === "/buy");
await page.goto(new URL("/", page.url()).href);
await until("the request is on the first screen", async () => (await page.locator("#recent").textContent())?.includes("45"));
adb("shell", "input", "keyevent", "KEYCODE_HOME");
await sleep(3000);
world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
await until("the phone says the payment arrived", () => notices().includes("45 USDC arrived"), 200_000);
await until("then it stops watching", () => !adb("shell", "dumpsys", "activity", "services", APP).includes("WatchService"), 130_000);
check("nothing asked for an unknown address", world.unknown.length === 0);
process.exit();
