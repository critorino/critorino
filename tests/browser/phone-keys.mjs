// A key saved on the Android app: saving it, sending with a fingerprint, the daily limit, a look-alike address, and what
// happens when somebody adds a fingerprint. Needs a build made with --dev and an emulator with a screen lock and one
// fingerprint, added in Settings as finger 1. Run: node phone-keys.mjs [folder for photos]
import { adb, check, finger, openApp, photo, shown, sleep, tap, type, until } from "./android.mjs";
import { USDC_BASE } from "./world.ts";

const PHRASE = "test test test test test test test test test test test junk";
const FIRST = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const FRIEND = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";
const IMPOSTOR = "0x505ea1b2c3d4e5f60718293a4b5c6d7e8f9a8fd9";
const THIRD = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const folder = process.argv[2];
const picture = (name) => folder && photo(`${folder}/phone-${name}.png`);

const { page, world } = await openApp();
world.give("BASE", FIRST, 1_000_000_000n, USDC_BASE);
world.give("BASE", FIRST, 10n ** 16n);
await page.getByRole("button", { name: "Watch an existing wallet" }).click();
await page.getByRole("button", { name: "Recovery phrase" }).click();
await page.locator("#connect-done").click();
await sleep(1500);
await type("Recovery phrase", PHRASE);
await tap("Continue");
await page.locator('input[name="protection"][value="device"]').check();
await page.locator("#protect-done").click();
await until("the wallet is watched", async () => /\d/.test((await page.locator("#total-value").textContent()) ?? ""), 60_000);

const open = async (view) => {
  await page.locator("#menu").click();
  await page.locator(`.nav [data-view-link="${view}"]`).click();
};
await open("keys");
await page.locator("#saved-save").click();
await sleep(1500);
picture("save");
await type("Recovery phrase", PHRASE);
await tap("Save the key");
await sleep(1500);
picture("finger");
await finger(1);
await until("the key is saved with a fingerprint", async () => (await page.locator("#saved-facts").textContent())?.includes("$500 left today"));

const move = async (to, amount) => {
  await open("treasury");
  await page.locator("[data-move]:visible").first().click();
  await page.locator("#move-what").selectOption("BASE:USDC");
  await page.locator("#move-to").fill(to);
  await page.locator("#move-to-2").fill(to);
  await page.locator("#move-amount").fill(amount);
  await page.locator("#move-check").click();
  await page.locator("#move-plan").filter({ hasText: "Ready" }).waitFor({ timeout: 40_000 }).catch(async (error) => {
    console.log("note  the window says:", await page.locator("#move-error").textContent(), "|", await page.locator("#move-plan").textContent());
    throw error;
  });
  await page.locator("#move-send").click();
  await sleep(1500);
};
const close = () => page.locator("#move-dialog [data-close]").first().click();
const sent = () => world.sent.filter((entry) => entry.token === USDC_BASE);

await move(FRIEND, "45");
check("the phone shows the amount, the address and that it is new", ["Send 45 USDC", FRIEND, "You have not sent to this address before"].every((text) => shown().includes(text)));
picture("approve");
await tap("Approve with fingerprint or face");
await sleep(1500);
await finger(7);
check("a stranger's finger sends nothing", sent().length === 0);
await finger(1);
await until("the right finger sends exactly what was approved", () => sent().length === 1 && sent()[0].recipient.toLowerCase() === FRIEND.toLowerCase() && sent()[0].amount === 45_000_000n, 40_000);
await sleep(1500);
if (sent().length !== 1) console.log("note ", (await page.locator("#move-plan").textContent()), "|", await page.locator("#move-error").textContent(), "|", JSON.stringify(world.sent, (_, value) => (typeof value === "bigint" ? String(value) : value)));
await close();

await move(FRIEND, "470");
check("more than the day's limit asks for the 12 words", shown().includes("$455 of today's limit is left") && shown().includes("Recovery phrase"));
await tap("Cancel");
await sleep(800);
await close();

await move(IMPOSTOR, "10");
check("an address that looks like the friend's is flagged", shown().includes("Stop and compare every character") && shown().includes(FRIEND));
picture("alike");
await tap("Cancel");
await sleep(800);
await close();
check("nothing else was sent", sent().length === 1);

// The key of an address from another wallet goes into the phone's own screen, and never into the web page.
const [OUTSIDE, OUTSIDE_KEY] = ["0x70997970C51812dc3A010C7d01b50e0d17dc79C8", "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"];
world.give("BASE", OUTSIDE, 30_000_000n, USDC_BASE);
world.give("BASE", OUTSIDE, 10n ** 16n);
await open("treasury");
await page.locator("[data-move]:visible").first().click();
await page.locator('[data-move-source="other"]').click();
check("the web page has no field for that key", await page.locator("#move-other-key").isHidden());
await page.locator("#move-other-address").fill(OUTSIDE.toLowerCase());
await page.locator("#move-what").selectOption("BASE:USDC");
for (const id of ["#move-to", "#move-to-2"]) await page.locator(id).fill(FRIEND);
await page.locator("#move-amount").fill("30");
await page.locator("#move-check").click();
await page.locator("#move-plan").filter({ hasText: "Ready" }).waitFor({ timeout: 40_000 });
await page.locator("#move-send").click();
await sleep(1500);
check("the phone asks for the private key of that address", shown().includes("Private key of the address it leaves from") && !shown().includes("fingerprint"));
picture("outside");
await type("Private key of the address it leaves from", OUTSIDE_KEY);
await tap("Approve and send");
await until("and sends from it", () => sent().length === 2 && sent()[1].from.toLowerCase() === OUTSIDE.toLowerCase() && sent()[1].amount === 30_000_000n, 40_000);
await sleep(1500);
await close();

await open("payouts");
await page.locator("#payout-people").fill(`${FRIEND}, 12.5, Luis\n${THIRD}, 7, Maria`);
await page.locator("#payout-check").click();
await page.locator("#payout-send:enabled").waitFor({ timeout: 40_000 });
await page.locator("#payout-send").click();
await sleep(1500);
check("the phone lists each person, their amount and the total", ["Pay 19.5 USDC to 2 people", "1. 12.5 USDC", FRIEND, "Luis", "2. 7 USDC", THIRD, "Maria", "new address"].every((text) => shown().includes(text)));
picture("payout");
await tap("Approve with fingerprint or face");
await sleep(1500);
await finger(1);
await until("one approval pays both, each their own amount", () => sent().length === 4 && sent()[2].amount === 12_500_000n && sent()[3].amount === 7_000_000n && sent()[3].recipient.toLowerCase() === THIRD.toLowerCase(), 60_000);
await until("the payout is on record", async () => (await page.locator("#payout-runs").textContent())?.includes("2 of 2 paid"), 30_000);
adb("root");
await sleep(3000);
const files = adb("shell", "cat", "/data/data/com.critorino.app/shared_prefs/saved.xml");
check("what the phone stores is encrypted", files.includes('name="data"') && !files.includes("test test") && !files.includes("CKS1"));
adb("unroot");
process.exit();
