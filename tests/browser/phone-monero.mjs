// Monero in the Android app: keys from the phrase typed on the phone's own screen, the 25 words, and a payment only this
// wallet can see, noticed with the app in the background. Needs a --dev build. Run: node phone-monero.mjs [folder for photos]
import { moneroAddressAt, moneroFromPhrase, moneroSeed } from "../../packages/chains/src/monero.ts";
import { APP, adb, check, openApp, photo, shown, sleep, tap, type, until } from "./android.mjs";

const PHRASE = "test test test test test test test test test test test junk";
const watch = moneroFromPhrase(PHRASE);
const folder = process.argv[2];
const picture = (name) => folder && photo(`${folder}/phone-${name}.png`);
const notices = () => adb("shell", "dumpsys", "notification", "--noredact").split("\n").filter((line) => /android\.(title|text)=/.test(line)).join("\n");

const { page, world } = await openApp();
await page.getByRole("button", { name: "Watch an existing wallet" }).click();
await page.getByRole("button", { name: "Recovery phrase" }).click();
await page.locator("#connect-done").click();
await sleep(1500);
await type("Recovery phrase", PHRASE);
await tap("Continue");
await page.locator('input[name="protection"][value="device"]').check();
await page.locator("#protect-done").click();
await page.locator("#shell").waitFor();
const open = async (view) => {
  await page.locator("#menu").click();
  await page.locator(`.nav [data-view-link="${view}"]`).click();
};
await open("keys");
await until("the phone's core and the web console agree on the Monero address", async () => (await page.locator("#key-facts").textContent())?.includes(moneroAddressAt(watch, 0, true)));
await page.locator("#xmr-more summary").click();
await page.locator("#xmr-seed").click();
await sleep(1500);
await type("Recovery phrase", PHRASE);
await tap("Show the 25 words");
await sleep(2000);
picture("monero-words");
const words = (await moneroSeed(PHRASE)).map((word, position) => `${position + 1}  ${word}`);
const seen = new Set(shown().split("\n"));
adb("shell", "input", "swipe", "540", "1900", "540", "700", "300");
await sleep(800);
for (const line of shown().split("\n")) seen.add(line);
check("the 25 words are on the phone's own screen", words.every((word) => seen.has(word)));
check("and not in the web page", !(await page.content()).includes((await moneroSeed(PHRASE)).slice(0, 3).join(" ")));
await tap("Done");
await sleep(1000);

async function request() {
  await open("payments");
  await page.locator("#link-amount").fill("100");
  await page.locator("#link-label").fill("Ana");
  await page.locator("#link-coin").selectOption("XMR");
  await page.locator("#link-form button[type=submit]").click();
  await page.locator("#link-result").waitFor();
  await sleep(1000);
  return Number(await page.locator("#result-index").textContent());
}

const index = await request();
adb("shell", "input", "keyevent", "KEYCODE_HOME");
await sleep(8000);
world.payMonero(moneroAddressAt(watch, index, true), 250_000_000_000n);
await until("the phone says the private payment arrived", () => notices().includes("0.25 XMR arrived"), 200_000);
await until("then it stops watching", () => !adb("shell", "dumpsys", "activity", "services", APP).includes("WatchService"), 130_000);
check("nothing asked for an unknown address", world.unknown.length === 0);

adb("shell", "am", "start", "-n", `${APP}/.MainActivity`);
await sleep(2000);
await request();
// Last, because it cuts the make-believe internet off.
adb("root");
await sleep(3000);
const list = adb("shell", "cat", "/data/data/com.critorino.app/shared_prefs/watch.xml");
check("the view key is not written down on the phone in the clear", list.length > 500 && list.includes('name="sealed"') && !list.includes(watch.view) && !list.includes("MONERO"));
adb("unroot");
process.exit();
