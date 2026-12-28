import type { Page } from "@playwright/test";

import { CONSOLE, expect, SHOP, test } from "./helpers.ts";
import { USDC_BASE, type World } from "./world.ts";

/** Only the apps open this page, so the server does not hand it out. */
const WATCH = `${CONSOLE}/watch.html`;

/** What the apps give to the page that waits for payments while nobody is looking. */
async function watch(page: Page, orders: readonly string[]): Promise<void> {
  await page.addInitScript(([names, address]) => {
    const told: string[] = [];
    const list = (names as string[]).map((order) => ({ order, label: order, mainnet: true, until: Date.now() + 3_600_000, rails: [{ network: "BASE", asset: "USDC", address }] }));
    Object.assign(window, { told, CritorinoWatch: { list: () => JSON.stringify(list), arrived: (order: string, title: string) => told.push(`${order}: ${title}`), idle: () => told.push("idle") } });
  }, [orders, SHOP] as const);
  await page.route(WATCH, (route) => route.fulfill({ path: "../../apps/web/dist/watch.html" }));
  await page.goto(WATCH);
}

const told = (page: Page): Promise<string[]> => page.evaluate(() => (window as unknown as { told: string[] }).told);
const starts = (page: Page): Promise<string | null> => page.evaluate(() => localStorage.getItem("critorino.watch.starts.v1"));
const pays = (world: World, amount: bigint): void => world.give("BASE", SHOP, amount, USDC_BASE);

test("a payment made while the phone had closed the watch is still announced", async ({ page, world }) => {
  pays(world, 7_000_000n);
  await watch(page, ["A-1"]);
  await expect.poll(() => starts(page)).toContain("7000000");
  await page.goto("about:blank");
  pays(world, 45_000_000n);
  await page.goto(WATCH);
  await expect.poll(() => told(page)).toEqual(["A-1: 45 USDC arrived"]);
});

test("money that was announced is not announced again, and the rest of the payment is", async ({ page, world }) => {
  await watch(page, ["A-1"]);
  await expect.poll(() => starts(page)).toContain('"0"');
  pays(world, 20_000_000n);
  await page.goto(WATCH);
  await expect.poll(() => told(page)).toEqual(["A-1: 20 USDC arrived"]);
  const asked = page.waitForResponse((response) => response.url().includes("base-rpc"));
  await page.goto(WATCH);
  await asked;
  await page.waitForTimeout(1_000);
  expect(await told(page)).toEqual([]);
  pays(world, 25_000_000n);
  await page.goto(WATCH);
  await expect.poll(() => told(page)).toEqual(["A-1: 25 USDC arrived"]);
});

test("what an address held before a request is not its payment", async ({ page, context, world }) => {
  pays(world, 7_000_000n);
  await watch(page, ["A-1"]);
  await expect.poll(() => starts(page)).toContain("7000000");
  const next = await context.newPage();
  pays(world, 45_000_000n);
  await watch(next, ["B-2"]);
  await expect.poll(() => starts(next)).toContain("52000000");
  expect(await told(next)).toEqual([]);
});
