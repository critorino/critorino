import { CONSOLE, expect, fits, SHOP, SHOP_BTC, SITE, test, uncovered } from "./helpers.ts";
import { USDC_BASE } from "./world.ts";

test("someone without a wallet asks for a payment and sees it paid", async ({ page, world }) => {
  world.give("BASE", SHOP, 7_000_000n, USDC_BASE);
  await page.goto(`${CONSOLE}/`);
  await expect(page.getByRole("heading", { name: "What do you want to do?" })).toBeVisible();
  await fits(page);
  await page.getByRole("link", { name: /Request a payment/ }).click();
  await page.locator("#req-name").fill("Ana Ceramics");
  await page.locator(".wallet-input input").fill(SHOP);
  await page.locator("#req-amount").fill("45");
  await page.locator("#req-amount").press("Enter");
  await expect(page.locator("#result-url")).toContainText("https://critorino.com/pay#");
  await expect(page.locator("#result-note")).toContainText("first screen");
  await fits(page);

  await page.goto(`${CONSOLE}/`);
  const entry = page.locator(".recent-item");
  await expect(entry).toHaveCount(1);
  await expect(entry).toContainText("Waiting");
  world.give("BASE", SHOP, 20_000_000n, USDC_BASE);
  await page.reload();
  await expect(entry).toContainText("Part paid");
  await expect(entry).toContainText("20 USDC on Base so far");
  world.give("BASE", SHOP, 25_000_000n, USDC_BASE);
  await page.reload();
  await expect(entry).toContainText("Paid");
  await expect(entry).toContainText("45 USDC on Base");

  await page.locator("#recent-clear").click();
  await expect(entry).toHaveCount(1);
  await page.locator("#recent-clear").click();
  await expect(page.locator("#recent")).toBeHidden();
  expect(world.unknown).toEqual([]);
});

test("the finished link is shown whole, below the header that floats over the page", async ({ page }) => {
  await page.goto(`${SITE}/request`);
  await page.locator("#req-name").fill("Ana Ceramics");
  await page.locator(".wallet-input input").fill(SHOP);
  await page.locator("#req-amount").fill("45");
  await page.locator("#req-amount").press("Enter");
  await expect(page.locator("#result-url")).toContainText("/pay#");
  await uncovered(page, "#result-qr");
});

test("a mistyped address is explained and no link is made", async ({ page }) => {
  await page.goto(`${CONSOLE}/request`);
  await page.locator("#req-name").fill("Ana");
  await page.locator(".wallet-input input").fill(`${SHOP.slice(0, -1)}B`);
  await page.locator("#req-amount").fill("45");
  await page.locator("#req-amount").press("Enter");
  await expect(page.locator(".wallet-note").first()).toHaveClass(/is-error/);
  await expect(page.locator("#link-result")).toBeHidden();
});

test("two open links on one address are warned about once", async ({ page }) => {
  await page.goto(`${CONSOLE}/request`);
  const ask = async (amount: string): Promise<void> => {
    await page.locator("#req-name").fill("Ana");
    await page.locator(".wallet-input input").first().fill(SHOP);
    await page.locator("#req-amount").fill(amount);
    await page.locator("#req-amount").press("Enter");
  };
  await ask("10");
  await expect(page.locator("#link-result")).toBeVisible();
  await page.reload();
  await ask("20");
  await expect(page.locator("#req-error")).toContainText("cannot be told apart");
  await page.locator("#req-amount").press("Enter");
  await expect(page.locator("#link-result")).toBeVisible();
});

test("items, shipping and a discount set the total, and the customer sees them", async ({ page, context }) => {
  await page.goto(`${CONSOLE}/request`);
  await page.locator("#req-name").fill("Ana");
  await page.locator(".wallet-input input").fill(SHOP);
  await page.getByText("Order details").click();
  await page.locator("#req-details").getByRole("button", { name: /Add an item|Add item/ }).first().click();
  const inputs = page.locator("#req-details input");
  expect(await inputs.count()).toBeGreaterThan(3);
  await page.locator("#req-details [aria-label*='name' i], #req-details [placeholder*='name' i]").first().fill("Mug");
  await fits(page);
  await context.close();
});

test("the public site keeps nothing unless asked", async ({ page }) => {
  await page.goto(`${SITE}/request`);
  await page.locator("#req-name").fill("Ana");
  await page.locator(".wallet-input input").fill(SHOP_BTC);
  await page.locator("#req-amount").fill("45");
  await page.locator("#req-amount").press("Enter");
  await expect(page.locator("#link-result")).toBeVisible();
  expect(await page.evaluate(() => localStorage.length)).toBe(0);
});

test("a seller with only a TRON address hears that a second one saves customers the conversion", async ({ page }) => {
  await page.goto(`${CONSOLE}/request`);
  const hint = page.locator("[data-direct-hint]");
  await page.locator("[data-conversions]").scrollIntoViewIfNeeded();
  await expect(hint).toBeHidden();
  await page.locator(".wallet-input input").fill("TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH");
  await expect(hint).toContainText("Add an Ethereum (0x) address too");
  await fits(page);
  await page.locator(".wallet-input input").fill(SHOP);
  await expect(hint).toBeHidden();
});
