import type { Page } from "@playwright/test";
import { accessible, CONSOLE, expect, fits, openView, SHOP, SHOP_BTC, SITE, test, watchWallet } from "./helpers.ts";
import { USDC_BASE } from "./world.ts";

const VIEWS = ["overview", "treasury", "payments", "buy", "swap", "activity", "payouts", "keys", "settings", "help"];
const LINK = `${CONSOLE}/pay#to=base:${SHOP}&to=bitcoin:${SHOP_BTC}&amount=45.00&name=Ana%20Ceramics&title=Two%20mugs&ref=INV-1`;

for (const look of ["light", "dark"] as const) {
  test(`every screen of the console can be used by everyone, ${look}`, async ({ page, world }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: look, reducedMotion: "reduce" });
    world.give("BASE", SHOP, 7_000_000n, USDC_BASE);
    await watchWallet(page);
    for (const view of VIEWS) {
      await openView(page, view);
      await page.waitForTimeout(500);
      await accessible(page, view);
      await fits(page);
    }
  });

  test(`the payment page can be used by everyone at every step, ${look}`, async ({ page, world }) => {
    test.setTimeout(120_000);
    await page.emulateMedia({ colorScheme: look, reducedMotion: "reduce" });
    world.give("BASE", SHOP, 0n, USDC_BASE);
    await page.goto(LINK);
    await expect(page.locator("#order-label")).toHaveText("Ana Ceramics");
    await accessible(page, "choosing");
    await page.locator('#coin-grid input[value="USDC"]').check({ force: true });
    await expect(page.locator("#pay-address")).toHaveText(SHOP);
    await accessible(page, "paying");
    world.give("BASE", SHOP, 20_000_000n, USDC_BASE);
    await expect(page.locator("#watch-status")).toContainText(/25|remain/i, { timeout: 30_000 });
    await accessible(page, "part paid");
    world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
    await expect(page.locator("#done-title")).toHaveText("Payment received", { timeout: 30_000 });
    await accessible(page, "paid");
    await page.goto("about:blank");
    await page.goto(`${LINK}&exp=1700000000`);
    await page.waitForTimeout(1_500);
    await accessible(page, "expired");
  });
}

const PAGES = ["/", "/request", "/buy", "/swap", "/api", "/download", "/shop", "/support", "/docs/links", "/guides", "/es/", "/es/request", "/es/buy", "/es/swap", "/es/download"];

/** The reader's own text size, as set in the browser. Only Chrome lets a test change it. */
async function letters(page: Page, percent: number): Promise<void> {
  const session = await page.context().newCDPSession(page);
  await session.send("Page.enable");
  await session.send("Page.setFontSizes", { fontSizes: { standard: 0.16 * percent, fixed: 0.13 * percent } });
  await session.detach();
}

const SIZES = [
  { name: "on a 320 px phone", width: 320, percent: 100 },
  { name: "on a phone with letters twice as big", width: 390, percent: 200 },
  { name: "on a computer with letters twice as big", width: 1280, percent: 200 },
];

for (const { name, width, percent } of SIZES) {
  test(`nothing goes past the edge ${name}`, async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "needs the browser's own text size");
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height: 700 });
    await letters(page, percent);
    for (const path of [...PAGES, LINK.slice(CONSOLE.length)]) {
      await test.step(path.slice(0, 24), async () => {
        await page.goto("about:blank");
        await page.goto(`${SITE}${path}`);
        await page.waitForTimeout(350);
        await fits(page);
      });
    }
    await letters(page, 100);
    await watchWallet(page);
    await letters(page, percent);
    for (const view of VIEWS) {
      await test.step(view, async () => {
        await openView(page, view);
        await page.waitForTimeout(300);
        await fits(page);
      });
    }
  });
}

/** Names the control in use when something else covers its middle, or it is off the screen. */
const hidden = (page: Page): Promise<string | null> => page.evaluate(() => {
  const control = document.activeElement;
  if (!control || control === document.body) return null;
  const { left, top, width, height } = control.getBoundingClientRect();
  if (width < 3 || height < 3) return null;
  const [x, y] = [left + width / 2, top + height / 2];
  const name = `${control.tagName.toLowerCase()} "${(control.getAttribute("aria-label") ?? control.textContent ?? "").trim().slice(0, 30)}"`;
  const over = document.elementFromPoint(Math.min(Math.max(x, 1), innerWidth - 1), Math.min(Math.max(y, 1), innerHeight - 1));
  if (top + height <= 0 || top >= innerHeight) return `${name} is off the screen`;
  const label = control.closest("label") ?? (control as HTMLInputElement).labels?.[0];
  const same = !over || control.contains(over) || over.contains(control) || label?.contains(over);
  return same ? null : `${name} is under ${over.tagName.toLowerCase()}.${over.getAttribute("class") ?? ""}`;
});

test("moving with the keyboard never leaves a control hidden", async ({ page, browserName, isMobile }) => {
  test.skip(browserName !== "chromium" || isMobile, "one browser with a keyboard is enough");
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/", "/request", "/buy", "/swap", "/shop", "/api", "/docs/links", LINK.slice(CONSOLE.length)]) {
    await page.goto("about:blank");
    await page.goto(`${SITE}${path}`);
    await page.waitForTimeout(500);
    const found: string[] = [];
    for (let step = 0; step < 90; step += 1) {
      await page.keyboard.press("Tab");
      const problem = await hidden(page);
      if (problem) found.push(problem);
    }
    expect.soft(found, path.slice(0, 24)).toEqual([]);
  }
});
