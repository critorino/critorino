// A new version installed over the one a person already has: the notice, and then their wallet, request and settings still there.
// Needs two builds made with --dev and the same test key. Run: node phone-update.mjs <old.apk> <new.apk>
import { mkdirSync, readFileSync } from "node:fs";

import { APP, adb, check, openApp, photo, sleep, tap, type, until } from "./android.mjs";

const [, , older, newer, pictures = "test-results/update"] = process.argv;
const PHRASE = "test test test test test test test test test test test junk";
const FIRST = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const NEW = JSON.parse(readFileSync(new URL("../../package.json", import.meta.url), "utf8")).version;
const version = () => /versionName=(\S+)/.exec(adb("shell", "dumpsys", "package", APP))?.[1];
mkdirSync(pictures, { recursive: true });

try { adb("uninstall", APP); } catch { /* It was not there. */ }
adb("install", older);
const before = version();
const old = await openApp();
old.world.give("ETHEREUM", FIRST, 2n * 10n ** 18n);
await old.page.getByRole("button", { name: "Watch an existing wallet" }).click();
await old.page.getByRole("button", { name: "Recovery phrase" }).click();
await old.page.locator("#connect-done").click();
await sleep(1500);
await type("Recovery phrase", PHRASE);
await tap("Continue");
await old.page.locator('input[name="protection"][value="device"]').check();
await old.page.locator("#protect-done").click();
await old.page.locator("#shell").waitFor();
await old.page.evaluate(() => { window.location.hash = "payments"; });
await old.page.locator("#link-amount").fill("45");
await old.page.locator("#link-label").fill("Ana Ceramics");
await old.page.locator("#link-form button[type=submit], [form=link-form]:visible").first().click();
await old.page.locator("#link-result").waitFor();
await old.page.evaluate(() => { window.location.hash = "overview"; });
await sleep(2500);

old.world.newest = { version: NEW, safeFrom: "0.1.0" };
await old.page.evaluate(() => localStorage.removeItem("critorino.latest.v1"));
await old.page.reload();
await until("the app somebody has says that a new version is out", async () => (await old.page.locator(".update:visible").textContent())?.includes(`Version ${NEW} is out`));
await sleep(1500);
photo(`${pictures}/1-notice.png`);

adb("install", "-r", newer);
check(`the new one takes the place of the old one (${before} to ${version()})`, before !== NEW && version() === NEW);
const now = await openApp({ keep: true });
await until("it opens on the same wallet, with nothing to set up again", () => now.page.locator("#shell").isVisible());
await sleep(3000);
photo(`${pictures}/2-after.png`);
check("the notice is gone", (await now.page.locator(".update:visible").count()) === 0);
await now.page.evaluate(() => { window.location.hash = "activity"; });
await until("the request made before the update is still in Activity", async () => (await now.page.locator("#invoice-table").textContent())?.includes("$45.00"));
photo(`${pictures}/3-activity.png`);
for (const view of ["buy", "swap", "payments"]) {
  await now.page.evaluate((name) => { window.location.hash = name; }, view);
  await sleep(2500);
  photo(`${pictures}/4-${view}.png`);
}
process.exit();
