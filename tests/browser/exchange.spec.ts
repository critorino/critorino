import type { Page } from "@playwright/test";

import { decodeLink } from "../../packages/core/src/readable-link.ts";
import { CONSOLE, expect, fits, openView, SHOP, SITE, test, uncovered, watchWallet } from "./helpers.ts";

const XMR = "888tNkZrPN6JsEgekjMnABU4TBzc2Dt29EPAvkRxbANsAnjyPbb3iQ1YBRk1UXcdRsiKc9dhwMVgN5S9cQUiyoogDavup3H";

/** The fee is there for whoever asks, and nobody is made to read it. */
async function feeBehindDetails(page: Page, lines: string, fee: string): Promise<void> {
  await expect(page.locator("main")).toContainText("Every fee is already taken out");
  await expect(page.locator("main")).not.toContainText(/%|market (?:price|rate)/, { useInnerText: true });
  await page.locator(".fee-details:visible summary").click();
  await expect(page.locator(lines)).toBeVisible();
  await expect(page.locator(lines)).toContainText(`Service fee${fee}`);
  await fits(page);
}

for (const [place, base] of [["the app", CONSOLE], ["the site", SITE]] as const) {
  test(`buying with a card on ${place}`, async ({ page, world }) => {
    await page.goto(`${base}/buy#coin=sol:sol&amount=100`);
    await expect(page.locator("#buy-receive")).toContainText("0.47", { timeout: 20_000 });
    await fits(page);
    await expect(page.locator("main")).toContainText(/photo ID or passport/);
    await expect(page.locator("#buy-route")).toContainText("another coin and the exchange service's address there, which is normal");
    await feeBehindDetails(page, "#buy-lines", "2%");
    await page.locator("#buy-address").fill("9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");
    await page.locator("#buy-address").press("Enter");
    await page.waitForURL(/card-page\.example/);
    world.purchase = "done";
    await page.goto(`${base}/`);
    if (base === CONSOLE) {
      await expect(page.locator(".recent-item")).toContainText("Delivered");
      await expect(page.locator(".recent-item")).toContainText("100 USD");
    }
  });
}

test("whoever comes back from the card page without paying can open it again, and sees the coins sent", async ({ page, world }) => {
  await page.goto(`${SITE}/buy#coin=sol:sol&amount=100`);
  await expect(page.locator("#buy-receive")).toContainText("0.47", { timeout: 20_000 });
  await page.locator("#buy-address").fill("9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");
  await page.locator("#buy-address").press("Enter");
  await page.waitForURL(/card-page\.example/);
  await page.goto(`${SITE}/buy`);
  const again = page.locator('a[href="https://card-page.example/pay/1"]:visible');
  await expect(again).toHaveCount(1, { timeout: 20_000 });
  await expect(page.locator("#buy-submit")).toBeHidden();
  await expect(page.locator("#buy-status")).toContainText("Waiting for the card payment");
  await fits(page);
  world.purchase = "done";
  await page.reload();
  await expect(page.locator("#buy-status")).toContainText(`Transaction ${"ab".repeat(32)}.`, { timeout: 20_000 });
  await expect(again).toHaveCount(0);
  await fits(page);
});

test("a purchase or a swap that nobody remembers leaves an empty form, not an endless wait", async ({ page, world }) => {
  world.forgotten = true;
  await page.goto(`${SITE}/buy`);
  await page.evaluate(() => { localStorage.setItem("critorino.buy.pending", JSON.stringify("pu_old")); localStorage.setItem("critorino.swap.pending", JSON.stringify("sw_old")); });
  await page.reload();
  await expect(page.locator("#buy-form")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#buy-status")).toBeEmpty();
  await page.goto(`${SITE}/swap`);
  await expect(page.locator("#swap-form")).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => [localStorage.getItem("critorino.buy.pending"), localStorage.getItem("critorino.swap.pending")])).toEqual([null, null]);
});

test("every public page works in a browser that keeps nothing", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`${page.url()}: ${error.message}`));
  await page.addInitScript(() => Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("Denied", "SecurityError"); } }));
  for (const [path, part] of [["buy", "#buy-form"], ["swap", "#swap-form"], ["request", "#request-form"], ["shop", "main"], ["support", "main"], ["", "main"]] as const) {
    await page.goto(`${SITE}/${path}`);
    await expect(page.locator(part)).toBeVisible({ timeout: 20_000 });
  }
  expect(problems).toEqual([]);
});

test("a phone that only offers a comma for decimals can type any amount", async ({ page }) => {
  await page.goto(`${SITE}/buy#coin=sol:sol`);
  await page.locator("#buy-amount").fill("100,50");
  await expect(page.locator("#buy-receive")).toContainText("0.47", { timeout: 20_000 });
  await page.locator("#buy-amount").fill("1,000");
  await expect(page.locator("main")).toContainText("Enter the amount to pay, as in 100 or 100.50.");
  await page.goto(`${SITE}/swap#from=btc:btc&to=sol:sol`);
  await page.locator("#swap-amount").fill("0,01");
  await expect(page.locator("#swap-receive")).toContainText(/\d/, { timeout: 20_000 });
  await page.goto(`${SITE}/request`);
  await page.locator("#req-name").fill("Ana");
  await page.locator(".wallet-input input").fill(SHOP);
  await page.locator("#req-amount").fill("1.250,75");
  await page.locator("#req-amount").press("Enter");
  await expect(page.locator("#result-url")).toContainText("/pay#");
  const { a } = decodeLink((await page.locator("#result-url").textContent() ?? "").split("#")[1]!.trim());
  expect(a).toBe(1250.75);
});

for (const tool of ["buy", "swap"] as const) {
  test(`${tool}: the form is there before its coins are, keeps what is typed and pushes nothing down`, async ({ page }) => {
    let arrive = (): void => undefined;
    const coins = new Promise<void>((done) => { arrive = done; });
    await page.route(/\/v1\/ramp\//, async (route) => { await coins; await route.fallback(); });
    await page.goto(`${SITE}/${tool}`);
    const send = page.locator(`#${tool}-submit`);
    await page.locator(`#${tool}-amount`).fill("250");
    await expect(send).toBeDisabled();
    await page.locator(".picker-button").first().click();
    await expect(page.locator(".picker-empty:visible")).toHaveText("Loading…");
    const below = page.locator(".tool-faq").first();
    const before = (await below.boundingBox())!.y;
    arrive();
    await expect(page.locator(".picker-option:visible").first()).toBeVisible({ timeout: 20_000 });
    await page.keyboard.press("Escape");
    await expect(send).toBeEnabled();
    await expect(page.locator(`#${tool}-amount`)).toHaveValue("250");
    expect(Math.abs((await below.boundingBox())!.y - before)).toBeLessThan(40);
  });
}

test("too small an amount is explained", async ({ page }) => {
  await page.goto(`${CONSOLE}/buy#coin=sol:sol&amount=5`);
  await expect(page.locator("#buy-quote-note")).toContainText("start at about 10 USD", { timeout: 20_000 });
});

test("Bitcoin with a card is one payment, like any other coin", async ({ page, world }) => {
  await page.goto(`${CONSOLE}/buy#coin=btc:btc&amount=300`);
  await expect(page.locator("#buy-receive")).toContainText("0.47", { timeout: 20_000 });
  await expect(page.locator("#buy-address-label")).toHaveText("Your BTC address on Bitcoin");
  await expect(page.locator("main")).not.toContainText(/two steps|2 steps/);
  await page.locator("#buy-address").fill("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
  await page.locator("#buy-address").press("Enter");
  await expect(page.getByRole("heading", { name: "Card page" })).toBeVisible();
  expect(world.bought).toEqual([expect.objectContaining({ to: "btc:btc", address: "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq" })]);
  world.purchase = "done";
  await page.goto(`${CONSOLE}/buy`);
  await expect(page.locator("#buy-status")).toContainText("Done.");
  await expect(page.locator("#buy-next")).toBeHidden();
});

test("the console buys any coin on sale, for the wallet's own address when it can show that coin", async ({ page, world }) => {
  await watchWallet(page);
  await openView(page, "buy");
  const address = page.locator("#buy-address");
  await page.locator("#buy-amount").fill("100");
  await expect(page.locator("#buy-receive")).toContainText("0.47", { timeout: 20_000 });
  const own = await address.inputValue();
  expect(own).toMatch(/^bc1q/);
  await expect(page.locator("#buy-form")).toContainText("Your own address, number");
  await page.getByLabel("Which of your addresses").first().fill("3");
  await expect(address).not.toHaveValue(own);
  await fits(page);

  await page.locator("#buy-coin button").first().click();
  await page.locator("#buy-coin input").fill("sol");
  await page.locator("#buy-coin [role=option]").first().click();
  await expect(address).not.toHaveValue(/^bc1q/);
  await address.fill("");
  await page.getByRole("button", { name: "Use my address" }).first().click();
  await expect(address).not.toHaveValue("");
  const mine = await address.inputValue();
  await expect(page.locator("#buy-recap-get")).toContainText("SOL");
  await address.press("Enter");
  await expect(page.locator("#buy-status")).not.toBeEmpty();
  expect(world.bought).toEqual([expect.objectContaining({ address: mine })]);
});

test("in the console Buy and Swap are two screens, and a swap pays the wallet and refunds it", async ({ page }) => {
  await watchWallet(page);
  await openView(page, "swap");
  await expect(page.locator("#buy-form")).toBeHidden();
  await expect(page.locator("#swap-address")).toHaveValue(/^T/, { timeout: 20_000 });
  await expect(page.locator("#swap-refund")).toHaveValue(/^bc1q/);
  await page.locator("#swap-amount").fill("0.1");
  await expect(page.locator("#swap-receive")).toContainText("5.12", { timeout: 20_000 });
  await fits(page);
  await page.locator("#swap-refund").press("Enter");
  await expect(page.locator("#deposit-amount")).toHaveText("0.1 BTC", { timeout: 20_000 });
  await fits(page);
  await openView(page, "buy");
  await openView(page, "swap");
  await expect(page.locator("#deposit-amount")).toHaveText("0.1 BTC");
});

test("a swap left open in the version before stays in sight until its owner puts it away", async ({ page }) => {
  await watchWallet(page);
  await page.evaluate(() => localStorage.setItem("critorino.console.swap", JSON.stringify({ id: "sw_before", pay: "0.2", from: { ticker: "XMR" }, depositAddress: "888deposit" })));
  await openView(page, "swap");
  const old = page.locator("#old-swap");
  await expect(old).toContainText("0.2 XMR to 888deposit. Reference sw_before.");
  await expect(old.getByRole("link", { name: "Get help with it" })).toBeVisible();
  await fits(page);
  await old.getByRole("button", { name: "It is finished" }).click();
  await expect(old).toBeHidden();
  await openView(page, "buy");
  await openView(page, "swap");
  await expect(old).toBeHidden();
});

test("a swap gives a deposit address and follows it to the end", async ({ page, world }) => {
  await page.goto(`${CONSOLE}/swap#from=btc:btc&to=xmr:xmr&amount=0.1`);
  await expect(page.locator("#swap-receive")).toContainText("5.12", { timeout: 20_000 });
  await feeBehindDetails(page, "#swap-lines", "1%");
  await page.locator("#swap-address").fill(XMR);
  await page.locator("#swap-refund").fill("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
  await page.locator("#swap-refund").press("Enter");
  await expect(page.locator("#deposit-address")).toHaveText("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
  await expect(page.locator("#deposit-amount")).toHaveText("0.1 BTC");
  await fits(page);
  world.swap = "done";
  await page.reload();
  await expect(page.locator("#deposit-track")).toContainText("Sent to your wallet");
  await fits(page);
  await page.goto(`${CONSOLE}/`);
  await expect(page.locator(".recent-item")).toContainText("Delivered");
});

test("the address to send to is shown whole, below the header that floats over the page", async ({ page }) => {
  await page.goto(`${SITE}/swap#from=btc:btc&to=xmr:xmr&amount=0.1`);
  await expect(page.locator("#swap-receive")).toContainText("5.12", { timeout: 20_000 });
  await page.locator("#swap-address").fill(XMR);
  await page.locator("#swap-refund").fill("bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq");
  await page.locator("#swap-refund").press("Enter");
  await expect(page.locator("#deposit-amount")).toHaveText("0.1 BTC");
  await uncovered(page, "#deposit-qr");
});

for (const [place, base, words] of [
  ["your own computer", CONSOLE, { takes: "Bitcoin takes two steps: your card buys Litecoin", label: "Your LTC address on Litecoin", next: "Step 2: change it into Bitcoin" }],
  ["the site, in Spanish", `${SITE}/es`, { takes: "Bitcoin lleva dos pasos: tu tarjeta compra Litecoin", label: "Tu dirección de LTC en Litecoin", next: "Paso 2: cámbialo por Bitcoin" }],
] as const) {
  test(`paid straight to the buyer, Bitcoin takes two steps and the page leads through both on ${place}`, async ({ page, world }) => {
    world.cardPays = "buyer";
    await page.goto(`${base}/buy#coin=btc:btc&amount=300`);
    await expect(page.locator("#buy-quote-note")).toContainText(words.takes, { timeout: 20_000 });
    await expect(page.locator("#buy-address-label")).toHaveText(words.label);
    await expect(page.locator("#buy-receive")).toContainText("5.12");
    await expect(page.locator("main")).not.toContainText(/another coin and|otra moneda y/);
    await expect(page.locator("#buy-lines")).toContainText("1%");
    await fits(page);
    await page.locator("#buy-address").fill("ltc1qw508d6qejxtdg4y5r3zarvary0c5xw7kgmn4n9");
    await page.locator("#buy-address").press("Enter");
    await expect(page.getByRole("heading", { name: "Card page" })).toBeVisible();
    expect(world.bought).toEqual([expect.objectContaining({ to: "ltc:ltc", address: "ltc1qw508d6qejxtdg4y5r3zarvary0c5xw7kgmn4n9" })]);
    world.purchase = "done";
    await page.goto(`${base}/buy`);
    await expect(page.locator("#buy-next")).toHaveText(words.next);
    await fits(page);
    await page.locator("#buy-next").click();
    await expect(page.locator("#swap-from")).toContainText("LTC", { timeout: 20_000 });
    await expect(page.locator("#swap-to")).toContainText("BTC");
    await expect(page.locator("#swap-amount")).toHaveValue("0.47");
  });
}

test("what is wrong is shown where the person can see it, on every screen", async ({ page, world }) => {
  await page.goto(`${CONSOLE}/swap#from=btc:btc&to=sol:sol&amount=0.1`);
  await expect(page.locator("#swap-receive")).toContainText("5.12", { timeout: 20_000 });
  await page.locator("#swap-address").fill("9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");
  await page.locator("#swap-address").press("Enter");
  await expect(page.locator("#swap-error")).toContainText("Enter your refund address");
  await expect(page.locator("#swap-error")).toBeInViewport();
  await uncovered(page, "#swap-error");
  world.purchase = "buying";
  await page.goto(`${CONSOLE}/buy#coin=sol:sol&amount=100`);
  await expect(page.locator("#buy-receive")).toContainText("0.47", { timeout: 20_000 });
  await page.locator("#buy-address").fill("9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin");
  await page.locator("#buy-address").press("Enter");
  await expect(page.getByRole("heading", { name: "Card page" })).toBeVisible();
  await page.goto(`${CONSOLE}/buy`);
  await expect(page.locator("#buy-status")).toContainText("Reference pu_test1");
  await expect(page.locator("#buy-status")).toBeVisible();
});

test("on a phone the list of coins is a sheet at the bottom, with nothing over it", async ({ page }, info) => {
  test.skip(!["iphone", "android"].includes(info.project.name), "only phones have the sheet");
  await page.goto(`${CONSOLE}/buy#amount=100`);
  await page.locator("#buy-coin button").first().click();
  const last = page.locator("#buy-coin .picker-option").last();
  await expect(last).toBeInViewport();
  // It slides in, so it is measured until it rests.
  await expect.poll(() => page.locator("#buy-coin .picker-panel").evaluate((panel) => Math.round(panel.getBoundingClientRect().bottom) - window.innerHeight)).toBe(0);
  expect(await last.evaluate((element) => { const { left, top, width, height } = element.getBoundingClientRect(); return element.contains(document.elementFromPoint(left + width / 2, top + height / 2)); })).toBe(true);
});

test("while swaps are off, coins that need one are not offered", async ({ page, world }) => {
  world.services = { buy: true, swap: false };
  world.cardPays = "buyer";
  await page.goto(`${CONSOLE}/buy#amount=100`);
  await page.locator("#buy-coin button").first().click();
  await page.keyboard.type("bitcoin");
  await expect(page.locator("#buy-coin")).toContainText("No coin matches that search");
});

test("where the exchange accepts nobody, both pages say so before asking for anything", async ({ page, world }) => {
  world.away = true;
  for (const base of [SITE, CONSOLE]) {
    for (const [path, words] of [["buy", "Buying crypto with a card is not offered in your country"], ["swap", "Swaps are not offered in your country"]] as const) {
      await page.goto(`${base}/${path}`);
      await expect(page.locator(`#${path}-off`)).toContainText(words, { timeout: 20_000 });
      await expect(page.locator(`#${path}-form`)).toBeHidden();
      await fits(page);
    }
  }
  await page.goto(`${SITE}/es/buy`);
  await expect(page.locator("#buy-off")).toContainText("no se ofrece en tu país");
  await page.goto(`${CONSOLE}/`);
  await expect(page.locator('.home-tool[data-tool="request"]')).toBeVisible();
  await expect(page.locator('.home-tool[data-tool="buy"]')).toBeHidden();
  await expect(page.locator('.home-tool[data-tool="swap"]')).toBeHidden();
});

test("with the services off, the first screen offers only what works", async ({ page, world }) => {
  world.services = { buy: false, swap: false };
  await page.goto(`${CONSOLE}/`);
  await expect(page.getByRole("link", { name: /Request a payment/ })).toBeVisible();
  await page.waitForTimeout(1500);
  await expect(page.locator('.home-tool[data-tool="buy"]')).toBeHidden();
  await expect(page.locator('.home-tool[data-tool="swap"]')).toBeHidden();
});

test("a coin can be found by name and picked with the keyboard", async ({ page }) => {
  await page.goto(`${CONSOLE}/buy#amount=100`);
  await page.locator("#buy-coin button").first().click();
  await page.keyboard.type("monero");
  await page.keyboard.press("Enter");
  await expect(page.locator("#buy-coin")).toContainText("XMR");
  expect(SHOP).toMatch(/^0x/);
});
