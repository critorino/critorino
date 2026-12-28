import { readFile } from "node:fs/promises";

import { CONSOLE, expect, FIRST, fits, openView, PHRASE, SHOP, test, watchWallet } from "./helpers.ts";
import { spendingKeyAt } from "../../packages/chains/src/keys.ts";
import { decodeLink } from "../../packages/core/src/readable-link.ts";
import { USDC_BASE } from "./world.ts";

const ETHER = 10n ** 18n;

test("a new wallet shows twelve words, keeps none of them and opens", async ({ page }) => {
  await page.goto(`${CONSOLE}/`);
  await page.getByRole("button", { name: "Create a new wallet" }).click();
  const words = await page.locator(".phrase-word").allInnerTexts();
  expect(words).toHaveLength(12);
  await fits(page);
  await expect(page.locator("#create-done")).toBeDisabled();
  await page.locator("#create-confirm").check();
  await page.locator("#create-done").click();
  await page.locator('input[name="protection"][value="device"]').check({ force: true });
  await page.locator("#protect-done").click();
  await expect(page.locator("#shell")).toBeVisible();
  const stored = await page.evaluate(() => JSON.stringify(Object.entries(localStorage)));
  for (const word of words) expect(stored).not.toContain(` ${word.replace(/^\d+\s*/, "").trim()} `);
  expect(stored).not.toContain("xpub");
});

test("a watched wallet shows its balances and a request made in it", async ({ page, world }) => {
  world.give("ETHEREUM", FIRST, 2n * ETHER);
  world.give("BASE", FIRST, 150_000_000n, USDC_BASE);
  await watchWallet(page);
  await expect(page.locator("#total-value")).toContainText("8,150", { timeout: 40_000 });
  await fits(page);
  for (const view of ["treasury", "payments", "buy", "swap", "activity", "keys", "settings", "help", "overview"]) {
    await openView(page, view);
    await fits(page);
  }
  await openView(page, "payments");
  await page.locator("#link-amount").fill("30");
  await page.locator("#link-label").fill("Ana");
  await page.locator("[form=link-form]:visible").click();
  await expect(page.locator("#result-url")).toContainText("critorino.com/pay#");
  await openView(page, "activity");
  await expect(page.locator("#invoice-table")).toContainText("$30.00");
  expect(world.unknown).toEqual([]);
});

test("opened in two tabs, the newest one has the console and no request is lost", async ({ page, context }) => {
  const request = async (tab: typeof page, amount: string): Promise<void> => {
    await openView(tab, "payments");
    await tab.locator("#link-amount").fill(amount);
    await tab.locator("#link-label").fill("Ana");
    await tab.locator("[form=link-form]:visible").click();
    await expect(tab.locator("#result-url")).toContainText("/pay#");
  };
  await watchWallet(page);
  await request(page, "30");
  const second = await context.newPage();
  await second.goto(`${CONSOLE}/#activity`);
  await expect(second.locator("#invoice-table")).toContainText("$30.00");
  await expect(page.getByRole("heading", { name: "The console is open in another tab" })).toBeVisible();
  await expect(page.locator("#shell")).toBeHidden();
  await fits(page);
  await request(second, "45");
  await page.getByRole("button", { name: "Use it here" }).click();
  await expect(page.locator("#shell")).toBeVisible();
  await openView(page, "activity");
  await expect(page.locator("#invoice-table")).toContainText("$45.00");
  await expect(page.locator("#invoice-table")).toContainText("$30.00");
  await expect(second.locator("#shell")).toBeHidden();
});

test("a token that only shares the name, or one cent of the real one, never marks a request as paid", async ({ page, world }) => {
  test.setTimeout(90_000);
  await watchWallet(page);
  await openView(page, "payments");
  await page.locator("#link-amount").fill("50");
  await page.locator("#link-label").fill("Ana");
  await page.locator("[form=link-form]:visible").click();
  await expect(page.locator("#result-url")).toContainText("/pay#");
  const url = (await page.locator("#result-url").textContent() ?? "").trim();
  const address = decodeLink(url.split("#")[1] ?? "").r.BASE!;
  await openView(page, "activity");
  const status = async (text: RegExp): Promise<void> => {
    await page.locator("#refresh").click();
    await expect(page.locator("#refresh")).toBeEnabled({ timeout: 30_000 });
    await expect(page.locator("#invoice-table .status-cell")).toHaveText(text);
  };
  world.list("BASE", address, 50_000_000n, `0x${"14".repeat(20)}`, "USDC");
  await status(/^Awaiting payment$/);
  await expect(page.locator("#history-table")).not.toContainText("50 USDC");
  world.list("BASE", address, 10_000n, USDC_BASE, "USDC");
  await status(/^Underpaid0\.01 of 50 USDC$/);
  world.list("BASE", address, 49_990_000n, USDC_BASE, "USDC");
  await status(/^Paid50 USDC$/);
  await fits(page);
});

test("what is typed in Settings survives balances that arrive meanwhile", async ({ page }) => {
  await watchWallet(page);
  await expect(page.locator("#refresh-status")).toContainText("Updated", { timeout: 40_000 });
  await openView(page, "settings");
  await page.locator("#set-gap").fill("33");
  await page.locator("#set-theme").selectOption("dark");
  await page.locator("#refresh").click();
  await expect(page.locator("#refresh")).toBeDisabled();
  await expect(page.locator("#refresh")).toBeEnabled({ timeout: 40_000 });
  await expect(page.locator("#set-gap")).toHaveValue("33");
  await expect(page.locator("#set-theme")).toHaveValue("dark");
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await openView(page, "overview");
  await openView(page, "settings");
  await expect(page.locator("#set-gap")).toHaveValue("33");
});

test("the network chosen for a payment link survives balances that arrive meanwhile", async ({ page }) => {
  await watchWallet(page);
  await expect(page.locator("#refresh-status")).toContainText("Updated", { timeout: 40_000 });
  await openView(page, "payments");
  await page.locator("#link-coin").selectOption("USDC");
  await page.locator("#link-network").selectOption("BASE");
  await page.locator("#refresh").click();
  await expect(page.locator("#refresh")).toBeDisabled();
  await expect(page.locator("#refresh")).toBeEnabled({ timeout: 40_000 });
  await expect(page.locator("#link-network")).toHaveValue("BASE");
  await page.locator("#link-coin").selectOption("BTC");
  await expect(page.locator("#link-network")).toHaveValue("BITCOIN");
  await page.locator("#link-coin").selectOption("USDC");
  await expect(page.locator("#link-network")).toHaveValue("");
});

test("a password locks the console, and a wrong one does not open it", async ({ page }) => {
  await watchWallet(page, "a long enough password");
  await page.reload();
  await expect(page.getByRole("heading", { name: "Unlock the console" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Request a payment" })).toBeVisible();
  await page.locator("#unlock-pass").fill("not the right one");
  await page.locator("#unlock-pass").press("Enter");
  await expect(page.locator("#unlock-error")).not.toBeEmpty({ timeout: 20_000 });
  await page.locator("#unlock-pass").fill("a long enough password");
  await page.locator("#unlock-pass").press("Enter");
  await expect(page.locator("#shell")).toBeVisible({ timeout: 20_000 });
});

test("a backup file brings the wallet back on another browser", async ({ page }, info) => {
  test.skip(info.project.name === "iphone", "WebKit's phone mode does not hand the file to the test");
  await watchWallet(page);
  await openView(page, "keys");
  await page.locator("#backup-pass").fill("another long password");
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#backup-save").click()]);
  const path = await file.path();
  expect(await readFile(path, "utf8")).not.toContain("xpub");
  await page.evaluate(() => { localStorage.clear(); indexedDB.deleteDatabase("critorino"); });
  await page.goto(`${CONSOLE}/`);
  await page.getByRole("button", { name: "Restore a backup file" }).click();
  await page.locator("#restore-file").setInputFiles(path);
  await page.locator("#restore-pass").fill("another long password");
  await page.locator("#restore-done").click();
  await expect(page.getByRole("heading", { name: "Protect this console" })).toBeVisible({ timeout: 20_000 });
  await page.locator('input[name="protection"][value="device"]').check({ force: true });
  await page.locator("#protect-done").click();
  await expect(page.locator("#shell")).toBeVisible();
});

async function openMove(page: import("@playwright/test").Page): Promise<void> {
  await openView(page, "treasury");
  await page.getByRole("button", { name: "Send", exact: true }).first().click();
  await expect(page.locator("#move-dialog")).toBeVisible();
}

test("sending USDC moves exactly that, to exactly there", async ({ page, world }) => {
  world.give("BASE", FIRST, 150_000_000n, USDC_BASE);
  world.give("BASE", FIRST, ETHER / 100n);
  await watchWallet(page);
  await expect(page.locator("#total-value")).toContainText("190", { timeout: 40_000 });
  await openMove(page);
  await page.locator("#move-what").selectOption("BASE:USDC");
  await page.locator("#move-to").fill(SHOP);
  await page.locator("#move-to-2").fill(SHOP);
  await page.locator("#move-phrase").fill(PHRASE);
  await page.locator("#move-amount").fill("999999");
  await page.locator("#move-check").click();
  await expect(page.locator("#move-error")).toContainText("USDC on Base, less than this");
  await page.locator("#move-amount").fill("12.5");
  await page.locator("#move-check").click();
  await expect(page.locator("#move-plan")).toContainText("Ready", { timeout: 30_000 });
  expect(world.sent).toEqual([]);
  await page.locator("#move-send").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#move-plan")).toContainText("Sent", { timeout: 40_000 });
  const usdc = world.sent.filter((entry) => entry.token === USDC_BASE);
  expect(usdc.length + world.sent.filter((entry) => entry.token === null).length).toBeGreaterThan(0);
  for (const entry of usdc) {
    expect(entry.recipient).toBe(SHOP);
    expect(entry.amount).toBe(12_500_000n);
  }
  await expect(page.locator("#move-phrase")).toHaveValue("");
});

test("the wrong recovery phrase signs nothing", async ({ page, world }) => {
  world.give("BASE", FIRST, ETHER);
  await watchWallet(page);
  await expect(page.locator("#total-value")).toContainText("4,000", { timeout: 40_000 });
  await openMove(page);
  await page.locator("#move-what").selectOption("BASE:ETH");
  await page.locator("#move-to").fill(SHOP);
  await page.locator("#move-to-2").fill(SHOP);
  await page.locator("#move-check").click();
  await expect(page.locator("#move-error")).toContainText("Write how much ETH to send");
  await page.locator('[data-move-all="yes"]').click();
  await page.locator("#move-phrase").fill("legal winner thank year wave sausage worth useful legal winner thank yellow");
  await page.locator("#move-check").click();
  await expect(page.locator("#move-error")).toContainText("does not belong");
  expect(world.sent).toEqual([]);
});

test("USDT on TRON with no TRX for its fee is offered the exact TRX it lacks, not sent to fail", async ({ page, world }) => {
  const [first, second] = [0, 1].map((index) => spendingKeyAt(PHRASE, "TRON", index).address);
  world.give("TRON", second!, 75_000_000n, "USDT");
  await watchWallet(page);
  await expect(page.locator("#total-value")).toContainText("75", { timeout: 40_000 });
  await openView(page, "treasury");
  const check = async (): Promise<void> => {
    await page.locator("[data-view=treasury] [data-move]").click();
    await page.locator("#move-what").selectOption("TRON:USDT");
    for (const id of ["#move-to", "#move-to-2"]) await page.locator(id).fill("TWer2Ygk5TEheHp3TPuYeqxmB6SsGZmaL6");
    await page.locator('[data-move-all="yes"]').click();
    await page.locator("#move-phrase").fill(PHRASE);
    await page.locator("#move-check").click();
  };
  await check();
  await expect(page.locator("#move-error")).toContainText("1 address needs TRX for fees first. Send gives them 7.1 TRX each from address 0", { timeout: 40_000 });
  await expect(page.locator("#move-plan")).toContainText("needs 6.43 TRX more for the network fee");
  await expect(page.locator("#move-send")).toBeEnabled();
  await fits(page);
  await page.keyboard.press("Escape");

  world.give("TRON", second!, 6_428_500n);
  world.give("TRON", first!, 1n);
  await check();
  await expect(page.locator("#move-plan")).toContainText("Ready", { timeout: 40_000 });
  await expect(page.locator("#move-error")).toBeEmpty();
});

test("every address shows at once, thousands of them, each with its network's own coin beside its tokens", async ({ page, world }) => {
  const TRON = "TWer2Ygk5TEheHp3TPuYeqxmB6SsGZmaL6", SOLANA = "oeYf6KAJkLYhBuR8CiGc6L4D4Xtfepr85fuDgA9kq96";
  world.give("POLYGON", FIRST, 25n * 10n ** 17n);
  world.give("POLYGON", FIRST, 40_000_000n, "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359");
  world.give("TRON", TRON, 7_000_000n);
  world.give("TRON", TRON, 12_000_000n, "USDT");
  world.give("SOLANA", SOLANA, 3_000_000_000n);
  world.down.add("mempool.space").add("blockstream.info");
  await watchWallet(page);
  await openView(page, "treasury");
  const rows = page.locator("#treasury-table tbody tr");
  await expect(rows).toHaveCount(25, { timeout: 3_000 });
  await expect(rows.first()).toContainText("bc1");

  const first = async (network: string): Promise<import("@playwright/test").Locator> => { await page.locator("#treasury-network").selectOption(network); return rows.first(); };
  await expect(await first("POLYGON")).toContainText("2.5 POL", { timeout: 30_000 });
  await expect(await first("POLYGON")).toContainText("40 USDC");
  await expect(await first("TRON")).toContainText("7 TRX");
  await expect(await first("TRON")).toContainText("12 USDT");
  await expect(await first("SOLANA")).toContainText("3 SOL");

  await page.locator("#treasury-network").selectOption("BASE");
  await page.locator("#treasury-count").selectOption("10000");
  await expect(page.locator("#treasury-pager")).toContainText("Page 1 of 400");
  await page.locator("#treasury-search").fill("9999");
  await expect(rows).toHaveCount(1);
  await expect(rows.first()).toContainText("9999");
  const deep = (await rows.first().locator(".address-cell a").textContent())!;
  world.give("BASE", deep, 5_000_000n, USDC_BASE);
  await page.getByRole("button", { name: "Read these balances" }).click();
  await expect(rows.first()).toContainText("5 USDC", { timeout: 15_000 });

  // Found once, it is read again with the rest from then on.
  await page.locator("#treasury-search").fill("");
  await page.locator("#refresh").click();
  await page.locator("#treasury-funded").check({ force: true });
  await expect(page.locator("#treasury-table")).toContainText("9999", { timeout: 40_000 });
  await fits(page);
});

test("a copy button is an icon that turns into a tick", async ({ page, context, browserName }) => {
  if (browserName === "chromium") await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await watchWallet(page);
  await openView(page, "treasury");
  const copy = page.locator("#treasury-table .copy").first();
  await expect(copy).toHaveAccessibleName("Copy address 0");
  await copy.click();
  if (browserName !== "chromium") return;
  await expect(copy).toHaveClass(/is-copied/);
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(await page.locator("#treasury-table .address-cell a").first().textContent());
  await expect(copy).not.toHaveClass(/is-copied/, { timeout: 4_000 });
});

test("a temporary address is opened from Settings, says what is missing, and new links use it", async ({ page }) => {
  let installed = false;
  await page.route("**/api/tunnel", (route) => route.fulfill({ json: (route.request().postDataJSON() as { open: boolean }).open ? (installed ? { url: "https://quiet-river.trycloudflare.com" } : { url: null, missing: true }) : { url: null } }));
  await watchWallet(page);
  await openView(page, "settings");
  await page.locator("#tunnel-toggle").click();
  await expect(page.locator("#tunnel-missing")).toContainText("cloudflared");
  installed = true;
  await page.locator("#tunnel-toggle").click();
  await expect(page.locator("#link-home-now")).toContainText("https://quiet-river.trycloudflare.com");
  await expect(page.locator("#tunnel-missing")).toBeHidden();
  await openView(page, "payments");
  await page.locator("#link-amount").fill("5");
  await page.locator("#link-label").fill("Ana");
  await page.locator("[form=link-form]:visible").click();
  await expect(page.locator("#result-url")).toContainText("quiet-river.trycloudflare.com", { timeout: 30_000 });
  await openView(page, "settings");
  await page.locator("#tunnel-toggle").click();
  await expect(page.locator("#link-home-now")).toContainText("critorino.com");

  await page.locator("label.choice", { hasText: "My own address" }).click();
  await page.locator("#own-address summary").click();
  await expect(page.locator("#own-address")).toContainText("Publish it on Cloudflare");
  await fits(page);
});

test("Help answers by topic, and its links stay on Help", async ({ page }) => {
  await watchWallet(page);
  await openView(page, "help");
  await page.locator(".help-nav").getByText("Sending money").click();
  await expect(page.locator("#view-title")).toHaveText("Help");
  await expect(page.locator("#help-send")).toBeInViewport();
  await page.locator("#help-send summary").first().click();
  await expect(page.locator("#help-send")).toContainText("Check first");
  await fits(page);
});

test("a request shows what the customer will see, and can last until a date", async ({ page }) => {
  await watchWallet(page);
  await openView(page, "payments");
  await page.locator("#link-amount").fill("1250.5");
  await page.locator("#link-label").fill("Ana Ceramics");
  await expect(page.locator("#pv-amount")).toHaveText("$1,250.50");
  await expect(page.locator("#pv-name")).toHaveText("Ana Ceramics");
  await page.locator("#link-coin").selectOption("USDC");
  await expect(page.locator("#pv-coins .chip")).toHaveCount(1);
  await expect(page.locator("#link-coin-picker button").first()).toContainText("USDC");
  await page.locator("#link-expiry").selectOption("custom");
  await page.locator("#link-date").fill("2020-01-01T10:00");
  await page.locator("[form=link-form]:visible").click();
  await expect(page.locator("#link-error")).toContainText("in the future");
  await page.locator("#link-date").fill("2090-01-01T10:00");
  await page.locator("[form=link-form]:visible").click();
  await expect(page.locator("#link-result")).toBeVisible();
  await expect(page.locator("#result-note")).toContainText("2090");
  await fits(page);
  await page.locator("#result-new").click();
  await expect(page.locator("#link-result")).toBeHidden();
});

test("every step and every screen starts at its top, however far down the last one was read", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  const down = () => page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  const top = () => expect.poll(() => page.evaluate(() => window.scrollY)).toBe(0);
  await page.goto(CONSOLE);
  await page.getByRole("button", { name: "Watch an existing wallet" }).click();
  await top();
  await page.getByRole("button", { name: "Recovery phrase" }).click();
  await page.locator("#connect-phrase").fill(PHRASE);
  await page.locator("#connect-done").click();
  await top();
  await page.locator('input[name="protection"][value="device"]').check({ force: true });
  await page.locator("#protect-done").click();
  await expect(page.locator("#shell")).toBeVisible();
  await top();
  for (const view of ["treasury", "payments", "settings", "help", "overview"]) {
    await down();
    await openView(page, view);
    await top();
  }
});
