import AxeBuilder from "@axe-core/playwright";
import { test as base, expect, type Page } from "@playwright/test";

import { World } from "./world.ts";

export const CONSOLE = "http://localhost:4801";
export const SITE = "http://localhost:4802";
/** Hardhat's published test wallet. Everyone knows these words: never use them for money. */
export const PHRASE = "test test test test test test test test test test test junk";
export const FIRST = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
export const SHOP = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
export const SHOP_BTC = "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq";

/** Every test gets its own make-believe internet, and fails if the page logs an error or breaks its own security policy. */
export const test = base.extend<{ world: World; quiet: string[] }>({
  world: [async ({ context }, use) => {
    const world = new World();
    await world.install(context);
    await use(world);
  }, { auto: true }],
  quiet: [async ({ page }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(String(error)));
    page.on("console", (message) => {
      // Firefox reports a font it was still loading when the test left the page. That number means it was cut off; a missing font has another.
      if (message.type() === "error" && !/Failed to load resource|ERR_|NetworkError|due to access control checks|Cross-Origin Request Blocked|downloadable font: download failed .*status=2152398850/.test(message.text())) problems.push(message.text());
    });
    await use(problems);
    expect(problems).toEqual([]);
  }, { auto: true }],
});

export { expect };

export async function fits(page: Page): Promise<void> {
  const [content, screen] = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
  expect(content, "the page is not wider than the screen").toBeLessThanOrEqual((screen ?? 0) + 1);
  const cut = await page.evaluate(() => {
    const scrolls = (element: Element | null): boolean => element !== null && (/auto|scroll/.test(getComputedStyle(element).overflowX) || scrolls(element.parentElement));
    return Array.from(document.querySelectorAll("button, a.button, input, select, textarea"))
      .filter((control) => control.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && control.getBoundingClientRect().width > 1)
      .filter((control) => control.getBoundingClientRect().right > window.innerWidth + 1 && !scrolls(control.parentElement))
      .map((control) => (control.textContent?.trim() || control.id).slice(0, 40));
  });
  expect(cut, "controls past the edge of the screen").toEqual([]);
}

/** What a person with a screen reader, a keyboard or poor sight needs, as far as a program can tell. */
export async function accessible(page: Page, where = "this page"): Promise<void> {
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect.soft(found.violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 4).map((node) => `${node.target.join(" ")} ${/contrast of [\d.]+/.exec(node.failureSummary ?? "")?.[0] ?? ""}`).join(" | ")}`), where).toEqual([]);
}

/** Once the page has stopped moving, nothing lies over it: no header at its top, no bar at its middle. Being on screen is not enough. */
export async function uncovered(page: Page, selector: string): Promise<void> {
  const place = (): Promise<number> => page.evaluate(() => window.scrollY);
  await expect.poll(async () => {
    const before = await place();
    await page.waitForTimeout(300);
    if (before !== (await place())) return "moving";
    return page.locator(selector).evaluate((part) => {
      const { left, top, width, height } = part.getBoundingClientRect();
      return [top + Math.min(6, height / 2), top + height / 2].every((y) => part.contains(document.elementFromPoint(left + width / 2, y)));
    });
  }).toBe(true);
}

/** Creates a wallet that opens without a password and waits for the console. */
export async function watchWallet(page: Page, passphrase?: string, at = CONSOLE): Promise<void> {
  await page.goto(`${at}/`);
  await page.getByRole("button", { name: "Watch an existing wallet" }).click();
  await page.getByRole("button", { name: "Recovery phrase" }).click();
  await page.locator("#connect-phrase").fill(PHRASE);
  await page.locator("#connect-done").click();
  if (passphrase) {
    await page.locator("#protect-1").fill(passphrase);
    await page.locator("#protect-2").fill(passphrase);
  } else {
    await page.locator('input[name="protection"][value="device"]').check({ force: true });
  }
  await page.locator("#protect-done").click();
  await expect(page.locator("#shell")).toBeVisible();
}

export async function openView(page: Page, name: string): Promise<void> {
  const link = page.locator(`.nav [data-view-link="${name}"]`);
  const menu = page.locator("#menu");
  if (await menu.isVisible() && !(await page.locator(".sidebar.is-open").count())) await menu.click();
  await link.click();
  await expect(page.locator(`[data-view="${name}"]`)).toBeVisible();
}
