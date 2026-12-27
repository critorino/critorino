import AxeBuilder from "@axe-core/playwright";

import { CONSOLE, expect, fits, SITE, test } from "./helpers.ts";

const PAGES = ["/", "/request", "/buy", "/swap", "/docs", "/support", "/shop", "/license", "/download", "/integrations", "/open-source", "/terms", "/privacy", "/guides/accept-usdt", "/guides/ai-app-builders", "/guides/card-payments", "/guides/coinbase-commerce-alternative", "/guides/fees-and-limits", "/guides/get-paid-without-stripe", "/guides/invoice-in-usdc", "/guides/lemon-squeezy-alternative", "/guides/self-hosted-crypto-payments", "/guides/subscriptions-and-credits", "/guides/woocommerce-crypto-payments"];
const ENGLISH = ["/developers", "/docs/agents", "/docs/cards", "/docs/swap", "/api"];
const every = [...PAGES, ...ENGLISH, ...PAGES.map((path) => `/es${path}`)];

for (const path of every) {
  test(`${path} loads clean, fits and can be used by everyone`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const answer = await page.goto(`${SITE}${path}`);
    expect(answer?.status()).toBe(200);
    await page.evaluate(() => document.fonts.ready);
    await fits(page);
    await expect(page.locator("h1").first()).toBeVisible();
    const language = path.startsWith("/es") ? "es" : "en";
    expect(await page.locator("html").getAttribute("lang")).toBe(language);
    const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(found.violations.map(({ id, nodes }) => `${id}: ${nodes.slice(0, 3).map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
  });
}

for (const [path, title] of [["/no-such-page", "There is no page here"], ["/docs/nothing", "There is no page here"], ["/es/no-existe", "Aquí no hay ninguna página"]] as const) {
  test(`${path} says it does not exist, and tells search engines so`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const answer = await page.goto(`${SITE}${path}`);
    expect(answer?.status()).toBe(404);
    await expect(page.locator("h1")).toHaveText(title);
    expect(await page.locator('meta[name="robots"]').getAttribute("content")).toBe("noindex");
    await fits(page);
  });
}

test("every section is one press away, in a row or behind the menu", async ({ page }) => {
  await page.goto(`${SITE}/es/buy`);
  const menu = page.locator(".site-menu");
  const row = page.locator(".pill-nav");
  if (await row.isVisible()) {
    await expect(menu).toBeHidden();
    await row.getByRole("link", { name: "Guías" }).click();
  } else {
    await menu.getByLabel("Menú").click();
    await fits(page);
    await expect(menu.getByRole("link", { name: "Comprar" })).toHaveAttribute("aria-current", "page");
    await page.locator("h1").click({ position: { x: 4, y: 4 } });
    await expect(menu.getByRole("link", { name: "Guías" })).toBeHidden();
    await menu.getByLabel("Menú").click();
    await menu.getByRole("link", { name: "Guías" }).click();
  }
  await expect(page).toHaveURL(`${SITE}/es/docs`);
});

test("the opening turns by itself, waits while somebody reads and stays where it is put", async ({ page }) => {
  await page.clock.install();
  await page.goto(SITE);
  const tabs = page.locator(".stage-tabs button");
  const slides = page.locator(".slide");
  const chosen = (): Promise<number> => tabs.evaluateAll((list) => list.findIndex((tab) => tab.getAttribute("aria-pressed") === "true"));
  const finish = (): Promise<void> => page.evaluate(() => document.getAnimations().find((animation) => (animation as CSSAnimation).animationName === "stage-turn")?.finish());
  expect(await slides.count()).toBe(await tabs.count());
  await expect(page.locator("h1")).toBeVisible();
  await finish();
  await expect.poll(chosen).toBe(1);
  await expect(slides.nth(1)).toBeVisible();
  await expect(slides.nth(0)).toBeHidden();

  await tabs.last().click();
  await expect(slides.last()).toBeVisible();
  await finish();
  expect(await chosen()).toBe((await tabs.count()) - 1);
  await page.locator(".stage-pause").click();
  await finish();
  await expect.poll(chosen).toBe(0);
  await fits(page);
});

test("the opening holds still for people who ask for less movement", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(SITE);
  expect(await page.evaluate(() => document.getAnimations().some((animation) => (animation as CSSAnimation).animationName === "stage-turn"))).toBe(false);
  await expect(page.locator(".stage-pause")).toBeHidden();
  await page.locator(".stage-tabs button").nth(2).click();
  await expect(page.locator(".slide").nth(2)).toBeVisible();
});

test("the downloads and the license are in the menu, and every file has its button", async ({ page }) => {
  await page.goto(SITE);
  const menu = page.locator(".site-menu");
  if (await menu.isVisible()) await menu.getByLabel("Menu").click();
  const place = (await menu.isVisible()) ? menu : page.locator(".pill-nav");
  await expect(place.getByRole("link", { name: "My shop" })).toBeVisible();
  await expect(place.getByRole("link", { name: "License" })).toBeVisible();
  await place.getByRole("link", { name: "Download" }).click();
  await expect(page).toHaveURL(`${SITE}/download`);
  await expect(page.locator(".source-copy .button").first()).toHaveAttribute("href", /^https:\/\/github\.com\//);
  for (const system of ["windows", "linux", "android", "server"]) await expect(page.locator(`#${system} .button`)).toBeVisible();
});

test("tables wider than a tablet can be moved with the keyboard", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 1100 });
  await page.goto(`${SITE}/developers`);
  const wide = (): Promise<number[]> => page.locator(".table-card").evaluateAll((cards) => cards.filter((card) => card.scrollWidth > card.clientWidth + 1).map((card) => (card as HTMLElement).tabIndex));
  await page.evaluate(() => document.fonts.ready);
  await expect.poll(async () => [...new Set(await wide())]).toEqual([0]);
});

test("a click from one page of ours to another is not counted as a new visitor", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false });
    navigator.sendBeacon = (_url, body) => { (window as unknown as { visit: string }).visit = String(body); return true; };
  });
  const visit = async () => JSON.parse(await page.evaluate(() => (window as unknown as { visit: string }).visit)) as { page: string; host: string; from: string };
  await page.goto(`${SITE}/guides/accept-usdt?from=x-2`);
  expect(await visit()).toEqual({ page: "/guides/accept-usdt", host: "", from: "x-2" });
  for (const path of ["/request", "/buy", "/docs"]) {
    await page.evaluate((to) => { const link = Object.assign(document.createElement("a"), { href: to }); document.body.append(link); link.click(); }, path);
    await page.waitForURL(`${SITE}${path}`);
    expect(await visit()).toEqual({ page: path, host: new URL(SITE).host, from: "" });
  }
});

test("no link on the site is broken", async ({ page, request }, info) => {
  test.skip(info.project.name !== "chrome", "the same links in every browser");
  test.setTimeout(120_000);
  const seen = new Map<string, string>();
  for (const path of every) {
    await page.goto(`${SITE}${path}`);
    for (const href of await page.locator("a[href]").evaluateAll((links) => links.map((link) => (link as HTMLAnchorElement).href))) {
      if (href.startsWith(SITE)) seen.set(href, path);
    }
  }
  const broken: string[] = [];
  for (const [href, from] of seen) {
    const url = new URL(href);
    const answer = await request.get(url.origin + url.pathname);
    if (answer.status() !== 200) broken.push(`${href} on ${from}: ${answer.status()}`);
    else if (url.hash.length > 1 && !/^\/(?:es\/)?(?:pay|buy|swap|support|shop)$/.test(url.pathname) && !(await answer.text()).includes(`id="${url.hash.slice(1)}"`)) broken.push(`${href} on ${from}: no such section`);
  }
  expect(broken).toEqual([]);
});

test("the first screen and the payment page can be used by everyone", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const path of ["/", "/request", "/pay#to=base:0x927FcC1d1860E22448E7031cd74D47695178eADA&to=bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq&amount=45.00&name=Ana"]) {
    await page.goto(`${CONSOLE}${path}`);
    await page.waitForTimeout(700);
    const found = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(found.violations.map(({ id, nodes }) => `${path.slice(0, 9)} ${id}: ${nodes.slice(0, 3).map((node) => node.target.join(" ")).join(" | ")}`)).toEqual([]);
  }
});

test("the prompt for an AI assistant is filled in with the reader's own address and name", async ({ page, context }, info) => {
  for (const [path, place] of [["/guides/ai-app-builders", "on TRON"], ["/es/guides/ai-app-builders", "en TRON"]] as const) {
    await page.goto(`${SITE}${path}`);
    const [address, name] = [page.locator(".prompt-maker input").first(), page.locator(".prompt-maker input").last()];
    const card = page.locator(".prompt-maker + .code-card");
    await address.fill("not an address");
    await expect(address).toHaveAttribute("aria-invalid", "true");
    await expect(card).toContainText("0xYourAddress");
    await address.fill("TJRabPrwbZy45sbavfcjinPJC18kjpRTv8");
    await name.fill('Ana "Cakes"');
    await expect(card).toContainText(`TJRabPrwbZy45sbavfcjinPJC18kjpRTv8 ${place}`);
    await expect(card).toContainText('"Ana \\"Cakes\\""');
    await fits(page);
  }
  if (info.project.name !== "chrome") return;
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.locator(".prompt-maker + .code-card .copy").click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("TJRabPrwbZy45sbavfcjinPJC18kjpRTv8");
});
