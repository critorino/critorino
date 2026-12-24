import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";

import { brandDigest, signBrand } from "../../packages/core/src/brand.ts";
import { createPayload, encodePayload } from "../../packages/core/src/paylink.ts";
import { FakeApi, PASS, SHOP_KEY } from "./fake-api.ts";
import { expect, fits, SHOP, SITE, test } from "./helpers.ts";

const CREDITS = { id: "prd_00000000000000000001", kind: "credits", name: "100 images", description: "For the picture maker.", image: null, price: "5.00", months: null, credits: 100, accept: [{ network: "BASE", coin: "USDC" }], card: null, delivers: "Start here: https://example.com/start", archived: false, page: `${SITE}/item#prd_00000000000000000001` };

let api: FakeApi;

test.beforeEach(async ({ page, request }) => {
  test.skip(!(await (await request.get(`${SITE}/shop`)).text()).includes("shop-desk"), "build the site with CRITORINO_API=on");
  api = new FakeApi();
  await api.mount(page);
  await page.emulateMedia({ reducedMotion: "reduce" });
});

async function accessible(page: Page): Promise<void> {
  const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(found.violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
}

const tab = (page: Page, name: string): Promise<void> => page.locator(".shop-tabs button", { hasText: name }).click();

/** Enters with a key, as somebody who comes back. */
async function enter(page: Page, path = "/shop"): Promise<void> {
  await page.goto(`${SITE}${path}`);
  await page.locator("#key-input").fill(SHOP_KEY);
  await page.locator("#key-submit").click();
  await page.locator(".shop-tabs button").first().waitFor();
}

test("somebody new opens a shop, says where the money goes and has something for sale", async ({ page }) => {
  await page.goto(`${SITE}/shop`);
  await page.locator("#new-submit").click();
  await expect(page.locator("#new-error")).toHaveText("Write the name of your shop.");
  await page.locator("#new-name").fill("Ana Ceramics");
  await page.locator("#new-submit").click();
  await expect(page.locator(".copy-row code")).toHaveText(SHOP_KEY);
  await accessible(page);
  await page.getByRole("button", { name: "I saved it, continue" }).click();
  await page.getByRole("button", { name: "Add my address" }).click();
  await page.locator("textarea").fill("not an address");
  await page.getByRole("button", { name: "Add them" }).click();
  await expect(page.locator(".shop-view .field-error", { hasText: "not a Bitcoin, EVM, TRON, Solana or Monero address" })).toBeVisible();
  await page.locator("textarea").fill(SHOP);
  await page.getByRole("button", { name: "Add them" }).click();
  await expect(page.locator(".shop-rows")).toContainText("1 free address");

  await tab(page, "Products");
  await page.getByRole("button", { name: "Create the product" }).click();
  await expect(page.locator(".shop-view .field-error")).toHaveText("Write what you sell.");
  await page.getByLabel("What do you sell?").fill("Glaze club");
  await page.locator("#shop-view").getByText("Subscription", { exact: true }).click();
  await page.getByLabel("Price in dollars").fill("9,000");
  await page.getByRole("button", { name: "Create the product" }).click();
  await expect(page.locator(".shop-view .field-error")).toHaveText("Write the price in dollars, as in 9.00.");
  await page.getByLabel("Price in dollars").fill("9,00");
  await accessible(page);
  await page.getByRole("button", { name: "Create the product" }).click();
  await expect(page.locator(".shop-product")).toContainText("$9.00 a month");
  expect(api.asked.find(({ method, path }) => method === "POST" && path === "products")!.body).toMatchObject({ kind: "subscription", months: 1, price: "9.00", card: "off" });
  await page.getByText("Put it in an app built with AI").click();
  await expect(page.locator(".shop-code")).toContainText("prd_00000000000000000000/buy");
  await expect(page.locator(".shop-code")).not.toContainText("crt_");
  await fits(page);
});

test("every section fits, can be used by everyone and survives a reload", async ({ page }) => {
  test.setTimeout(150_000);
  api.products = [CREDITS];
  api.pools = { BASE: { available: 3, busy: 1, used: 0 }, SOLANA: { available: 1, busy: 0, used: 0 } };
  api.payments = [{ id: "pay_1", reference: "SALE-1", status: "pending", amount: "5.00", currency: "USD", description: "100 images", createdAt: "2026-12-20T10:00:00Z", checkoutUrl: null }];
  api.access = [{ id: "acc_1", product: { id: CREDITS.id, name: "100 images", kind: "credits" }, customer: "ana@example.com", paid: true, until: null, credits: 40, revoked: false }];
  api.webhooks = [{ id: "whk_9", main: true, name: null, url: "https://shop.example.com/a-long-address/that-goes-on-and-on/until-it-wraps", events: null, waiting: 0, lastError: "HTTP 500" }];
  api.license = { active: false, until: null, customers: { serving: 1, free: 10 }, includes: { payouts: true, ownAddress: true }, sale: { terms: [{ months: 1, priceUsd: "12.00" }, { months: 12, priceUsd: "89.00" }] } };
  await enter(page);
  for (const name of ["Start", "Products", "Customers", "Payments", "Addresses", "Notices", "Look", "License", "Password"]) {
    await tab(page, name);
    await expect(page.locator(".shop-view .glass, .shop-view .table").first()).toBeVisible();
    await fits(page);
    await accessible(page);
  }
  await tab(page, "Payments");
  await page.getByRole("button", { name: "Pretend it is paid" }).click();
  await expect(page.locator(".table .tag-paid")).toHaveText("Paid");
  await tab(page, "Customers");
  await page.locator(".table").getByRole("button", { name: "Close" }).click();
  await page.getByRole("button", { name: "Close it" }).click();
  await expect(page.locator(".table .tag")).toHaveText("Closed");
  await page.reload();
  await expect(page.locator(".table .tag")).toHaveText("Closed");
  await page.locator("#shop-leave").click();
  await page.locator("dialog").getByRole("button", { name: "Sign out" }).click();
  await page.reload();
  await expect(page.locator("#shop-gate")).toBeVisible();
});

test("somebody who asks for it stays signed in, and the password is never left readable", async ({ page, context }) => {
  await page.goto(`${SITE}/shop`);
  await page.locator("#key-input").fill(SHOP_KEY);
  await page.locator("#key-stay").check();
  await page.locator("#key-submit").click();
  await expect(page.locator("#shop-name")).toHaveText("Ana Ceramics");
  await expect.poll(() => page.evaluate(() => localStorage.length)).toBe(1);
  expect(await page.evaluate(() => JSON.stringify(localStorage))).not.toContain(SHOP_KEY);

  const again = await context.newPage();
  await api.mount(again);
  await again.goto(`${SITE}/shop`);
  await expect(again.locator("#shop-name")).toHaveText("Ana Ceramics");
  await again.close();

  await page.locator("#shop-leave").click();
  await page.getByRole("button", { name: "Stay" }).click();
  await expect(page.locator("#shop-desk")).toBeVisible();
  await page.locator("#shop-leave").click();
  await page.locator("dialog").getByRole("button", { name: "Sign out" }).click();
  await expect(page.locator("#shop-gate")).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
  await page.reload();
  await expect(page.locator("#shop-gate")).toBeVisible();
  await expect(page.locator("#saved-form")).toBeHidden();
});

test("after signing in the password stays covered until somebody asks", async ({ page }) => {
  await enter(page);
  await tab(page, "Password");
  await expect(page.locator(".copy-row code")).toContainText(SHOP_KEY.slice(-4));
  await expect(page.locator("#shop-view")).not.toContainText(SHOP_KEY);
  await page.getByRole("button", { name: "Show it" }).click();
  await expect(page.locator(".copy-row code")).toHaveText(SHOP_KEY);
});

test("the length chosen on the license page is the one the shop opens with", async ({ page }) => {
  api.license = { active: false, until: null, customers: { serving: 1, free: 10 }, includes: { payouts: false, ownAddress: false }, sale: { terms: [1, 3, 6, 12].map((months) => ({ months, priceUsd: "10.00" })) } };
  await page.goto(`${SITE}/license`);
  await page.locator(".term-offer a", { hasText: "3 months" }).click();
  await expect(page.locator('input[name="new-mode"][value="live"]')).toBeChecked();
  await page.locator("#key-input").fill(SHOP_KEY.replace("crt_test_", "crt_live_"));
  await page.locator("#key-submit").click();
  await expect(page.locator('input[name="license-months"][value="3"]')).toBeChecked();
});

test("the shop and its texts for the assistant are in Spanish too", async ({ page }) => {
  api.products = [CREDITS];
  api.pools = { BASE: { available: 1, busy: 0, used: 0 } };
  await enter(page, "/es/shop");
  await tab(page, "Productos");
  await expect(page.locator(".shop-product")).toContainText("por 100 créditos");
  await page.getByText("Ponerlo en una app hecha con IA").click();
  await expect(page.locator(".shop-code")).toContainText("Nunca me pidas una clave privada");
  await fits(page);
});

test("a buyer without an account pays, comes back and has what they bought", async ({ page }) => {
  api.products = [CREDITS];
  await page.goto(`${SITE}/item#${CREDITS.id}`);
  await expect(page.locator("#price")).toHaveText("$5.00");
  await expect(page.locator("#brand")).toHaveText("Ana Ceramics");
  await accessible(page);
  await fits(page);
  await page.locator("#buy").click();
  await page.waitForURL(/\/pay#later/);
  expect(api.asked.find(({ path }) => path.endsWith("/buy"))!.body).toEqual({ returnUrl: `${SITE}/item#${CREDITS.id}` });

  api.pass = { paid: true, status: "active", product: CREDITS, until: null, credits: 100, delivers: "Start here: https://example.com/start <b>now</b>", payment: null, lastPayment: "paid", renewUrl: "x" };
  await page.goto(`${SITE}/item#${CREDITS.id}`);
  await expect(page.locator("#owned")).toContainText("100 credits left.");
  await expect(page.locator("#delivers a")).toHaveAttribute("href", "https://example.com/start");
  await expect(page.locator("#delivers")).toContainText("<b>now</b>");
  await expect(page.locator("#pass")).toHaveText(PASS);
  await expect(page.locator("#offer")).toBeHidden();
  await accessible(page);
  await fits(page);

  api.pass = { ...api.pass, paid: false, status: "used_up", credits: 0, delivers: null };
  await page.reload();
  await expect(page.locator("#owned")).toContainText("You used all your credits");
  await page.locator("#more").click();
  await page.waitForURL(/\/pay#later/);
  expect(api.asked.filter(({ path }) => path.endsWith("/buy")).at(-1)!.body["pass"]).toBe(PASS);
});

test("a pass opens the purchase on another device, and a wrong one says so", async ({ page }) => {
  api.products = [CREDITS];
  api.pass = { paid: true, status: "active", product: CREDITS, until: null, credits: 7, delivers: null, payment: null, lastPayment: "paid", renewUrl: null };
  await page.goto(`${SITE}/item#${CREDITS.id}`);
  await page.locator("#have-pass").click();
  await page.locator("#pass-input").fill(PASS.replace("b", "c"));
  await page.locator("#pass-form button").click();
  await expect(page.locator("#pass-error")).toContainText("does not open anything");
  await page.locator("#pass-input").fill(PASS);
  await page.locator("#pass-form button").click();
  await expect(page.locator("#owned")).toContainText("7 credits left.");
  await page.goto(`${SITE}/item#prd_99999999999999999999`);
  await expect(page.locator("#error-body")).toContainText("This product does not exist");
});

test("the checkout wears the seller's look, and keeps ours when there is none", async ({ page }) => {
  const payload = createPayload({ amountUsd: "45.00", label: "Ana Ceramics", addresses: { BASE: SHOP }, index: 0, chainEnv: "mainnet", orderNumber: "ORDER-1" });
  const marked = `${SITE}/pay#${encodePayload({ ...payload, b: signBrand("secret", "brd_0123456789abcdef", brandDigest(payload)) })}`;
  await page.goto(marked);
  await expect(page.locator("#brand")).toHaveText("Ana Ceramics");
  await expect(page.locator("#credit")).toBeVisible();
  await expect(page.locator("html")).toHaveClass(/branded/);
  await accessible(page);
  api.brand = null;
  await page.reload();
  await expect(page.locator("#brand")).toHaveAttribute("aria-label", "Critorino");
  await expect(page.locator("#brand")).toBeVisible();
  await expect(page.locator("#credit")).toBeHidden();
  await page.goto("about:blank");
  api.asked.length = 0;
  await page.goto(`${SITE}/pay#${encodePayload(payload)}`);
  await expect(page.locator("#order-amount")).toHaveText("$45.00");
  expect(api.asked.filter(({ path }) => path === "brand")).toEqual([]);
});
