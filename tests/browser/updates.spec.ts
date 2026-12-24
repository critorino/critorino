import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { CONSOLE, expect, fits, openView, test, watchWallet } from "./helpers.ts";

const SITE = "https://critorino.com";

/** The console as the downloaded program serves it, with the site's answer under the test's control. */
async function program(page: Page, version: string, safeFrom = "0.1.0"): Promise<{ asked: number; answer: { version: string; safeFrom: string } | null }> {
  const site = { asked: 0, answer: { version, safeFrom } as { version: string; safeFrom: string } | null };
  await page.route("**/api/config", async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, json: { ...(await response.json() as object), updates: { version: "0.1.0", site: SITE } } });
  });
  await page.route("**/api/latest", (route) => {
    site.asked += 1;
    return site.answer ? route.fulfill({ json: site.answer }) : route.fulfill({ status: 502, json: { error: "down" } });
  });
  return site;
}

test("a new version is announced once, and stays away after Not now", async ({ page }) => {
  const site = await program(page, "0.2.0");
  await page.goto(`${CONSOLE}/`);
  const notice = page.locator(".update:visible");
  await expect(notice).toContainText("Version 0.2.0 is out");
  await expect(notice).toContainText("You have 0.1.0");
  await expect(notice.getByRole("link", { name: "Get version 0.2.0" })).toHaveAttribute("href", `${SITE}/#download`);
  await expect(page.locator("[data-version-note]:visible")).toContainText("asks critorino.com which one is the newest");
  await fits(page);
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(found.violations.map((violation) => `${violation.id}: ${violation.nodes[0]?.html}`)).toEqual([]);
  await notice.getByRole("button", { name: "Not now" }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(page.locator("#home-updates")).toBeVisible();
  await expect(notice).toHaveCount(0);
  expect(site.asked).toBe(1);
});

test("a security problem in this version comes back every time the program opens", async ({ page }) => {
  await program(page, "0.3.0", "0.2.0");
  await page.goto(`${CONSOLE}/`);
  const notice = page.locator(".update:visible");
  await expect(notice).toContainText("Version 0.3.0 fixes a security problem");
  await expect(notice).toContainText("before you move money");
  await notice.getByRole("button", { name: "Not now" }).click();
  await expect(notice).toHaveCount(0);
  await page.reload();
  await expect(notice).toContainText("fixes a security problem");
});

test("turned off, it asks nobody and says nothing", async ({ page }) => {
  const site = await program(page, "0.2.0");
  await page.goto(`${CONSOLE}/`);
  await expect(page.locator(".update:visible")).toBeVisible();
  await page.locator("#home-updates").uncheck();
  await expect(page.locator(".update:visible")).toHaveCount(0);
  await page.evaluate(() => localStorage.removeItem("critorino.latest.v1"));
  await page.reload();
  await expect(page.locator("#home-updates")).toBeVisible();
  await expect(page.locator("#home-updates")).not.toBeChecked();
  await page.waitForTimeout(500);
  expect(site.asked).toBe(1);
  await page.locator("#home-updates").check();
  await expect(page.locator(".update:visible")).toContainText("0.2.0");
  expect(site.asked).toBe(2);
});

test("it shows with a wallet open and before unlocking, and Settings turns it off", async ({ page }) => {
  await program(page, "0.2.0");
  await watchWallet(page, "a long enough password");
  const notice = page.locator(".update:visible");
  await expect(notice).toContainText("Version 0.2.0 is out");
  await fits(page);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Unlock the console" })).toBeVisible();
  await expect(notice).toContainText("Version 0.2.0 is out");
  await page.locator("#unlock-pass").fill("a long enough password");
  await page.locator("#unlock-pass").press("Enter");
  await expect(page.locator("#shell")).toBeVisible({ timeout: 20_000 });
  await openView(page, "settings");
  await page.locator("#set-updates").uncheck();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(notice).toHaveCount(0);
});

test("nothing is said when the site does not answer, or this is the newest", async ({ page }) => {
  const site = await program(page, "0.1.0");
  site.answer = null;
  await page.goto(`${CONSOLE}/`);
  await expect(page.locator("#home-updates")).toBeVisible();
  await page.reload();
  await expect.poll(() => site.asked).toBe(2);
  site.answer = { version: "0.1.0", safeFrom: "0.1.0" };
  await page.reload();
  await expect.poll(() => site.asked).toBe(3);
  await expect(page.locator(".update:visible")).toHaveCount(0);
});

test("a console on a server has no such switch, and asks nothing", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (request.url().endsWith("/api/latest")) asked.push(request.url()); });
  await page.goto(`${CONSOLE}/`);
  await expect(page.getByRole("heading", { name: "What do you want to do?" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator("#home-updates")).toBeHidden();
  expect(asked).toEqual([]);
});

test("the phone app from our site asks the site itself, and a store's copy asks nobody", async ({ page, world }) => {
  const asked: string[] = [];
  page.on("request", (request) => { if (/latest|downloads\.json/.test(request.url())) asked.push(request.url()); });
  await page.route("**/api/config", (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto(`${CONSOLE}/`);
  await expect(page.getByRole("heading", { name: "What do you want to do?" })).toBeVisible();
  await page.waitForTimeout(500);
  await expect(page.locator("#home-updates")).toBeHidden();
  expect(asked).toEqual([]);

  world.newest = { version: "0.3.0", safeFrom: "0.3.0" };
  await page.route(`${CONSOLE}/`, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: (await response.text()).replace("</title>", '</title><meta name="critorino-app" content="0.1.0" />') });
  });
  await page.reload();
  await expect(page.locator(".update:visible")).toContainText("Version 0.3.0 fixes a security problem");
  await expect(page.locator("[data-version-note]:visible")).toContainText("this phone's internet address");
  expect(asked).toEqual([`${SITE}/downloads.json`]);
});
