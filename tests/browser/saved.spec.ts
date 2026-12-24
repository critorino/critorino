import { readFile } from "node:fs/promises";

import type { Page } from "@playwright/test";

import { CONSOLE, FIRST, PHRASE, expect, fits, openView, test, watchWallet } from "./helpers.ts";
import { USDC_BASE } from "./world.ts";

const PASSWORD = "sending money 2026";
const FRIEND = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";
const IMPOSTOR = "0x505ea1b2c3d4e5f60718293a4b5c6d7e8f9a8fd9";

async function saveKey(page: Page, limit = "100"): Promise<void> {
  await openView(page, "keys");
  await page.locator("#saved-save").click();
  await fits(page);
  await page.locator("#saved-limit").fill(limit);
  await page.locator("#saved-phrase").fill(PHRASE);
  await page.locator("#saved-pass-1").fill(PASSWORD);
  await page.locator("#saved-pass-2").fill(PASSWORD);
  await page.locator("#saved-done").click();
  await expect(page.locator("#saved-facts")).toContainText(`$${limit}, with $${limit} left today`, { timeout: 40_000 });
}

async function fillMove(page: Page, to: string, amount: string): Promise<void> {
  await openView(page, "treasury");
  await page.locator("[data-move]:visible").first().click();
  await page.locator("#move-network").selectOption("BASE");
  await page.locator("#move-asset").selectOption("USDC");
  await page.locator("#move-to").fill(to);
  await page.locator("#move-to-2").fill(to);
  await page.locator("#move-amount").fill(amount);
}

test("a saved key sends with its password, within its limit, and only to the approved address", async ({ page, world }) => {
  test.setTimeout(120_000);
  world.give("BASE", FIRST, 10n ** 16n);
  world.give("BASE", FIRST, 500_000_000n, USDC_BASE);
  await watchWallet(page);
  await expect(page.locator("#total-value")).toContainText(/\d/, { timeout: 40_000 });
  await saveKey(page);
  const stored = await page.evaluate(() => localStorage.getItem("critorino.spend.v1") ?? "");
  for (const secret of [PHRASE, "xprv", PASSWORD]) expect(stored).not.toContain(secret);

  await fillMove(page, FRIEND, "45");
  await expect(page.locator("#move-phrase-field")).toBeHidden();
  await page.locator("#move-pass").fill("not the password");
  await page.locator("#move-check").click();
  await expect(page.locator("#move-error")).toHaveText("The password is wrong.", { timeout: 40_000 });
  await page.locator("#move-pass").fill(PASSWORD);
  await page.locator("#move-check").click();
  await expect(page.locator("#move-plan")).toContainText("Ready", { timeout: 40_000 });
  await expect(page.locator("#move-recipient")).toContainText("You have not sent to this address before");
  await page.locator("#move-send").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#move-plan")).toContainText("Sent", { timeout: 40_000 });
  expect(world.sent.filter((entry) => entry.token === USDC_BASE).map(({ network, recipient, amount }) => [network, recipient.toLowerCase(), amount])).toEqual([["BASE", FRIEND.toLowerCase(), 45_000_000n]]);
  await page.keyboard.press("Escape");

  // What was sent counts, so 60 more is over the 100 a day.
  await fillMove(page, FRIEND, "60");
  await page.locator("#move-pass").fill(PASSWORD);
  await page.locator("#move-check").click();
  await expect(page.locator("#move-error")).toContainText("$55 of today's limit is left", { timeout: 40_000 });
  await expect(page.locator("#move-send")).toBeDisabled();
  await page.locator("#move-words").click();
  await page.locator("#move-phrase").fill(PHRASE);
  await page.locator("#move-check").click();
  await expect(page.locator("#move-plan")).toContainText("Ready", { timeout: 40_000 });
  await expect(page.locator("#move-recipient")).toBeHidden();

  // An address that starts and ends like the friend's.
  await page.locator("#move-to").fill(IMPOSTOR);
  await page.locator("#move-to-2").fill(IMPOSTOR);
  await page.locator("#move-check").click();
  await expect(page.locator("#move-recipient")).toContainText(`a different one: ${FRIEND}`, { timeout: 40_000 });
  await fits(page);
  expect(world.sent.filter((entry) => entry.token === USDC_BASE)).toHaveLength(1);
});

test("a saved key is not in the backup, and deleting it brings the 12 words back", async ({ page }) => {
  test.setTimeout(120_000);
  await watchWallet(page);
  await saveKey(page, "250.50");
  await page.locator("#backup-pass").fill("a backup passphrase");
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-save").click()]);
  const text = await readFile(await file.path(), "utf8");
  const stored = JSON.parse(await page.evaluate(() => localStorage.getItem("critorino.spend.v1") ?? "{}")) as { sealed: { data: string } };
  expect(text).not.toContain(stored.sealed.data.slice(0, 40));
  await page.locator("#saved-forget").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#saved-facts")).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem("critorino.spend.v1"))).toBeNull();
});

test("a console opened from another address does not offer to keep a key", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", "only Chromium opens names under localhost by itself");
  await watchWallet(page, undefined, CONSOLE.replace("localhost", "shop.localhost"));
  await openView(page, "keys");
  await expect(page.locator("#saved-intro")).toContainText("only when the console runs on your own computer or phone");
  await expect(page.locator("#saved-save")).toBeHidden();
});
