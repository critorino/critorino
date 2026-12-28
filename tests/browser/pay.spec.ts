import { addressMark } from "../../packages/core/src/blocked.ts";
import type { Page } from "@playwright/test";

import { buildPaymentUrl, createPayload } from "../../packages/core/src/paylink.ts";
import { CONSOLE, expect, fits, SHOP, SHOP_BTC, SITE, test } from "./helpers.ts";
import { USDC_BASE } from "./world.ts";

const link = (extra = "", to = `to=base:${SHOP}&to=bitcoin:${SHOP_BTC}`): string => `${CONSOLE}/pay#${to}&amount=45.00&name=Ana%20Ceramics&title=Two%20mugs&ref=INV-1${extra}`;

/** A link with one coin goes straight to it, so the choice may not be there. */
async function choose(page: Page, coin: string): Promise<void> {
  await expect(page.locator("#order-label")).toBeVisible();
  const option = page.locator(`#coin-grid input[value="${coin}"]`);
  // The page glides to the next step after each choice, and a click in the middle of that would miss.
  await page.emulateMedia({ reducedMotion: "reduce" });
  if (await page.locator("#coin-grid").isVisible()) await option.check({ force: true });
}

test("a customer pays in USDC and the page notices", async ({ page, world }) => {
  world.give("BASE", SHOP, 9_000_000n, USDC_BASE);
  await page.goto(link("&item=Mug|2|20.00&shipping=5.00"));
  await expect(page.locator("#order-label")).toHaveText("Ana Ceramics");
  await expect(page.locator("#order-amount")).toContainText("$45.00");
  await choose(page, "USDC");
  await expect(page.locator("#pay-address")).toHaveText(SHOP);
  await expect(page.locator("#due-amount")).toContainText("45");
  await expect(page.locator("#guardrail")).toContainText("Base");
  await fits(page);
  // Where the amount stays on screen while the rest scrolls, nothing shows through it.
  const [position, background] = await page.locator("#step-pay .due").evaluate((bar) => { const style = getComputedStyle(bar); return [style.position, style.backgroundColor]; });
  if (position === "sticky") expect(background).toMatch(/^rgb\(/);
  world.give("BASE", SHOP, 20_000_000n, USDC_BASE);
  await expect(page.locator("#watch-status")).toContainText(/25|remain|partial/i, { timeout: 30_000 });
  world.give("BASE", SHOP, 25_000_000n, USDC_BASE);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 30_000 });
  await expect(page.locator("#pay-address")).toBeHidden();
  await fits(page);
});

const TRON = "TUEZSdKsoDHQMeZwihtdoBiN46zxhGWYdH";

test("another coin comes last, and on a small payment the page says it costs more", async ({ page }) => {
  const open = async (amount: string, lang = "en"): Promise<void> => {
    await page.goto("about:blank");
    await page.goto(`${CONSOLE}/pay#to=tron:${TRON}&to=polygon:${SHOP}&card=seller&amount=${amount}&name=Ana%20Ceramics&lang=${lang}`);
    await expect(page.locator('#coin-grid input[value="SWAP"]')).toBeAttached();
  };
  const last = page.locator("#coin-grid > *").last();
  await open("20.00");
  await expect(page.locator('#coin-grid input[value="CARD"]')).toBeAttached();
  await expect(last).toContainText("Another coin");
  await expect(last).toContainText("Costs more on small payments");
  await choose(page, "SWAP");
  await expect(page.locator("#swap-small")).toContainText("paying with it costs less");
  await fits(page);
  await open("50.00");
  await expect(last).toContainText("Bitcoin, Monero and more");
  await choose(page, "SWAP");
  await expect(page.locator("#swap-form")).toBeVisible();
  await expect(page.locator("#swap-small")).toBeHidden();
});

test("Bitcoin is seen before it is confirmed, and only then received", async ({ page, world }) => {
  await page.goto(link());
  await choose(page, "BTC");
  await expect(page.locator("#due-amount")).toContainText("0.00045");
  world.bitcoin.set(SHOP_BTC, [{ txid: "aa".repeat(32), value: 45_000, confirmed: false }]);
  await expect(page.locator("#done-title")).toHaveText("Payment seen", { timeout: 40_000 });
  world.bitcoin.set(SHOP_BTC, [{ txid: "aa".repeat(32), value: 45_000, confirmed: true }]);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 40_000 });
});

/** The page loads again, as phones do when somebody comes back from their wallet app. */
const back = (page: Page): Promise<unknown> => page.reload();

test("a payment that lands while the page is away is found when it loads again, and never asked for twice", async ({ page, world }) => {
  world.give("BASE", SHOP, 9_000_000n, USDC_BASE);
  await page.goto(link());
  await choose(page, "USDC");
  await expect(page.locator("#watch-status")).toContainText("Watching");
  await page.waitForFunction(() => /"baseline":"9000000"/.test(localStorage.getItem("critorino.pay.v1") ?? ""));
  world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
  await back(page);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 20_000 });
  await expect(page.locator("#pay-address")).toBeHidden();
  await back(page);
  await expect(page.locator("#done-title")).toHaveText("Payment received");
  await expect(page.locator("#step-coin")).toBeHidden();
  // Another order of the same shop, for the same money, is another payment.
  await page.goto("about:blank");
  await page.goto(link().replace("INV-1", "INV-2"));
  await expect(page.locator("#step-coin")).toBeVisible();
  await expect(page.locator("#stage-done")).toBeHidden();
});

test("a Bitcoin payment on its way is still on its way after the page loads again", async ({ page, world }) => {
  await page.goto(link());
  await choose(page, "BTC");
  await expect(page.locator("#due-amount")).toContainText("BTC");
  const amount = await page.locator("#due-amount").innerText();
  await page.waitForFunction(() => /"baseline":"0"/.test(localStorage.getItem("critorino.pay.v1") ?? ""));
  world.prices["bitcoin"] = 90_000;
  await back(page);
  await expect(page.locator("#due-amount")).toHaveText(amount);
  world.bitcoin.set(SHOP_BTC, [{ txid: "aa".repeat(32), value: 45_000, confirmed: false }]);
  await expect(page.locator("#done-title")).toHaveText("Payment seen", { timeout: 40_000 });
  await back(page);
  await expect(page.locator("#done-title")).toHaveText("Payment seen");
  world.bitcoin.set(SHOP_BTC, [{ txid: "aa".repeat(32), value: 45_000, confirmed: true }]);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 40_000 });
});

test("a link that expired says that it was paid, or keeps looking for the payment that was sent", async ({ page, world }) => {
  const due = new Date(Date.now() + 30_000).toISOString();
  await page.goto(link(`&expires=${due}`, `to=base:${SHOP}`));
  await choose(page, "USDC");
  await page.waitForFunction(() => /"baseline":"0"/.test(localStorage.getItem("critorino.pay.v1") ?? ""));
  await page.clock.install({ time: Date.now() + 60_000 });
  await back(page);
  await expect(page.locator("#watch-status")).toContainText("This link has expired, so it takes no new payments", { timeout: 20_000 });
  world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
  await page.clock.runFor(16_000);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 20_000 });
  await expect(page.locator("#done-extra")).toContainText("after the link expired");
  await back(page);
  await expect(page.locator("#done-title")).toHaveText("Payment received");
});

test("the amount of a coin that moves changes after 15 minutes, and one sent just before still counts", async ({ page, world }) => {
  await page.clock.install();
  await page.goto(link());
  await choose(page, "BTC");
  await expect(page.locator("#due-amount")).toContainText("0.00045 BTC");
  await page.waitForFunction(() => /"baseline":"0"/.test(localStorage.getItem("critorino.pay.v1") ?? ""));
  world.prices["bitcoin"] = 90_000;
  await page.clock.runFor(15 * 60_000 + 5_000);
  await expect(page.locator("#due-amount")).toContainText("0.0005 BTC");
  world.bitcoin.set(SHOP_BTC, [{ txid: "aa".repeat(32), value: 45_000, confirmed: true }]);
  await page.clock.runFor(20_000);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 20_000 });
  await expect(page.locator("#done-extra")).toBeHidden();
});

test("every coin can be paid when our server has no prices, and with a price service down", async ({ page, world }) => {
  world.served = "fallback";
  world.down.add("api.coingecko.com");
  await page.goto(link());
  await choose(page, "BTC");
  await expect(page.locator("#due-amount")).toContainText("0.00045");
  world.down.add("coins.llama.fi");
  await page.locator("#change-coin").click();
  await choose(page, "USDC");
  await expect(page.locator("#quote-note")).toContainText("Live prices are unavailable, so USDC is priced at $1.00");
  await page.locator("#change-coin").click();
  await choose(page, "BTC");
  await expect(page.locator("#toast")).toContainText("Live prices are unavailable right now");
});

test("a browser that keeps nothing can still pay", async ({ page, world }) => {
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("Denied", "SecurityError"); } }));
  await page.goto(link());
  await choose(page, "USDC");
  await expect(page.locator("#pay-address")).toHaveText(SHOP);
  await expect(page.locator("#watch-status")).toContainText("Watching");
  await page.waitForTimeout(500);
  world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 30_000 });
});

test("the email is asked for only when the chosen way to pay needs it", async ({ page }) => {
  await page.goto(link("&card=seller", `to=polygon:${SHOP}`));
  await choose(page, "CARD");
  await expect(page.locator("#card-email")).toBeVisible();
  await page.locator("#card-start").click();
  await expect(page.locator("#card-error")).toContainText("Enter your email address");
  await page.locator("#card-methods label", { hasText: "PayPal" }).click();
  await expect(page.locator("#card-email")).toBeHidden();
  await fits(page);
  await page.locator("#card-start").click();
  await page.waitForURL(/card-page\.example/);
});

test("a card payment on its way outlives the link's deadline, and its page can be opened again", async ({ page, world }) => {
  const due = new Date(Date.now() + 60_000).toISOString();
  await page.goto(link(`&card=seller&expires=${due}`, `to=polygon:${SHOP}`));
  await choose(page, "CARD");
  await page.locator("#card-email").fill("buyer@example.com");
  await page.locator("#card-start").click();
  await page.waitForURL(/card-page\.example/);
  await page.clock.install({ time: Date.now() + 120_000 });
  await page.goBack();
  await expect(page.locator("#card-status")).toContainText("Waiting for the card provider");
  await expect(page.locator("#card-continue")).toHaveAttribute("href", "https://card-page.example/card/1");
  await expect(page.locator("#card-email")).toBeHidden();
  await expect(page.locator("#stage-error")).toBeHidden();
  await fits(page);
  world.card = "paid";
  await page.clock.runFor(10_000);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 20_000 });
  await back(page);
  await expect(page.locator("#done-title")).toHaveText("Payment received");
  await expect(page.locator("#coin-grid")).toBeHidden();
});

test("a link that does not add up is refused with the reason", async ({ page }) => {
  await page.goto(link("&item=Mug|1|20.00"));
  await expect(page.locator("#stage-error")).toBeVisible();
  await expect(page.locator("#error-body")).not.toBeEmpty();
  await expect(page.locator("#stage-order")).toBeHidden();
});

test("a link with a reported address opens to a warning, and one with another address does not", async ({ page }) => {
  await page.route("**/blocked.json", async (route) => route.fulfill({ json: [await addressMark(SHOP)] }));
  await page.goto(`${SITE}/pay#to=base:${SHOP}&amount=10&name=Ana&lang=es`);
  await expect(page.locator("#error-body")).toContainText("fue denunciado y lo desactivamos");
  await expect(page.locator("#error-advice")).toBeHidden();
  await expect(page.locator("#stage-order")).toBeHidden();
  await page.goto("about:blank");
  await page.goto(`${SITE}/pay#to=bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq&amount=10&name=Ana`);
  await expect(page.locator("#stage-order")).toBeVisible();
});

test("an expired link takes no payment", async ({ page }) => {
  await page.goto(link("&expires=2024-01-01T00:00:00Z"));
  await expect(page.locator("#stage-error")).toBeVisible();
  await expect(page.locator("#error-body")).toContainText(/expired/i);
});

test("a tampered address stops the page", async ({ page }) => {
  await page.goto(link("", `to=base:${SHOP.slice(0, -1)}B`));
  await expect(page.locator("#stage-error")).toBeVisible();
});

test("the page speaks Spanish when the link asks for it", async ({ page }) => {
  await page.goto(link("&lang=es&item=Taza|1|40.00&shipping=5.00"));
  await expect(page.locator("#order-summary")).toContainText("Resumen del pedido");
  await expect(page.locator("#summary-lines")).toContainText("Envío");
  await expect(page.locator("body")).not.toContainText(/Order summary|Shipping|Pay with\b/);
});

test("a customer who covers the card fee sees how much it is", async ({ page }) => {
  await page.goto(link("&card=customer", `to=polygon:${SHOP}`));
  await choose(page, "CARD");
  await expect(page.locator("#card-fees")).toContainText("Includes a 6% service fee.");
  await expect(page.locator("#card-fees")).toContainText("The seller receives it as USDC on Polygon.");
});

test("a card payment states its total and the ID check before leaving, and not what the seller pays for it", async ({ page, world }) => {
  await page.goto(link("&card=seller", `to=polygon:${SHOP}`));
  await choose(page, "CARD");
  await expect(page.locator("#card-fees")).toHaveText("The seller covers the service fee.");
  await expect(page.locator("#card-verification")).toContainText(/ID|passport/i);
  await page.locator("#card-email").fill("buyer@example.com");
  await page.locator("#card-start").click();
  await page.waitForURL(/card-page\.example/);
  world.card = "paid";
  await page.goBack();
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 30_000 });
});

test("with no answer from a network the page says so instead of guessing", async ({ page, world }) => {
  world.down.add("base-rpc.publicnode.com");
  world.down.add("mainnet.base.org");
  await page.goto(link("", `to=base:${SHOP}`));
  await choose(page, "USDC");
  await expect(page.locator("#watch-status")).toContainText("Base is not answering", { timeout: 40_000 });
  await expect(page.locator("#stage-done")).toBeHidden();
});

test("a page made by a service asks for the amount that service waits for, in the coin the customer picks", async ({ page, world }) => {
  const link = buildPaymentUrl(CONSOLE, createPayload({
    amountUsd: "24.99", label: "Ana Ceramics", addresses: { BASE: SHOP, ETHEREUM: SHOP, BITCOIN: SHOP_BTC }, index: 0, chainEnv: "mainnet", expiresAt: Date.now() + 3_600_000, orderNumber: "WC-7",
    fixed: { BTC: ["0.00031234", "BITCOIN"], USDC: ["24.99", "BASE"] },
  }));
  await page.goto(link);
  await expect(page.locator("#coin-grid")).not.toContainText("Ether");
  await choose(page, "BTC");
  await expect(page.locator("#due-amount")).toContainText("0.00031234 BTC");
  await expect(page.locator("#quote-note")).toContainText("The amount stays the same until the time to pay runs out");
  await choose(page, "USDC");
  await expect(page.locator("#due-amount")).toContainText("24.99 USDC");
  await expect(page.locator("#step-network")).toBeHidden();
  world.give("BASE", SHOP, 24_990_000n, USDC_BASE);
  await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 40_000 });
});

test("a price that arrives late never becomes the amount of the coin chosen after it", async ({ page, world }) => {
  let asked = 0;
  await page.route("**/api/prices", async (route) => {
    asked += 1;
    if (asked === 1) await new Promise((resolve) => setTimeout(resolve, 2_500));
    await route.fulfill({ json: { rates: { BTC: 100_000, ETH: 4_000, USDC: 1, USDT: 1 }, source: "live" } });
  });
  await page.goto(link("", `to=base:${SHOP}&to=bitcoin:${SHOP_BTC}`));
  await choose(page, "BTC");
  await choose(page, "USDC");
  await expect(page.locator("#due-amount")).toContainText("USDC");
  const right = await page.locator("#due-amount").innerText();
  await page.waitForTimeout(3_500);
  expect(await page.locator("#due-amount").innerText()).toBe(right);
  expect(right).toMatch(/^45(?:\.00)? USDC$/);
  void world;
});

test("on a small phone, picking a coin brings its networks into view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 640 });
  await page.goto(`${CONSOLE}/pay#to=base:${SHOP}&to=polygon:${SHOP}&to=arbitrum:${SHOP}&to=bitcoin:${SHOP_BTC}&amount=45.00&name=Ana%20Ceramics`);
  await page.locator('#coin-grid input[value="USDC"]').check({ force: true });
  await expect(page.locator("#network-grid")).toBeInViewport({ ratio: 1 });
});
