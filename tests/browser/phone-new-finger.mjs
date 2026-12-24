// Run after phone-keys.mjs and after adding one more fingerprint in the emulator's Settings, as a thief who knows the screen
// lock would: the phone must have destroyed the saved key. Run: node phone-new-finger.mjs
import { check, openApp, shown, sleep, tap, until } from "./android.mjs";
import { USDC_BASE } from "./world.ts";

const FIRST = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const FRIEND = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";

const { page, world } = await openApp({ keep: true });
world.give("BASE", FIRST, 500_000_000n, USDC_BASE);
world.give("BASE", FIRST, 10n ** 16n);
await until("the wallet is still watched", async () => /\d/.test((await page.locator("#total-value").textContent()) ?? ""), 60_000);
await page.locator("#menu").click();
await page.locator('.nav [data-view-link="treasury"]').click();
await page.locator("[data-move]:visible").first().click();
await page.locator("#move-network").selectOption("BASE");
await page.locator("#move-asset").selectOption("USDC");
await page.locator("#move-to").fill(FRIEND);
await page.locator("#move-to-2").fill(FRIEND);
await page.locator("#move-amount").fill("5");
await page.locator("#move-check").click();
await page.locator("#move-plan").filter({ hasText: "Ready" }).waitFor({ timeout: 40_000 });
await page.locator("#move-send").click();
await sleep(1500);
await tap("Approve with fingerprint or face");
await sleep(1500);
check("the saved key no longer opens, and says why", shown().includes("when a fingerprint or face is added"));
await tap("Use the recovery phrase");
await sleep(800);
check("the 12 words still work", shown().includes("Recovery phrase"));
await tap("Cancel");
check("nothing was sent", world.sent.length === 0);
process.exit();
