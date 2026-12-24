import { moneroAddressAt, moneroFromPhrase } from "../../packages/chains/src/monero.ts";
import { buildPaymentUrl, createPayload } from "../../packages/core/src/paylink.ts";
import { CONSOLE, PHRASE, SHOP, SITE, expect, fits, openView, test, watchWallet } from "./helpers.ts";

const watch = moneroFromPhrase(PHRASE);
const XMR = 10n ** 12n;

const link = (index: number, change: { expiresAt?: number; language?: string } = {}): string => buildPaymentUrl(CONSOLE, createPayload({
  amountCoin: "0.25", label: "Ana", addresses: { MONERO: moneroAddressAt(watch, index, true) }, index, chainEnv: "mainnet", coin: "XMR", network: "MONERO", orderNumber: `XMR-${index}`, ...change,
}));

test("a request in Monero is made, seen while it waits and paid once in a block", async ({ page, world }) => {
  test.setTimeout(120_000);
  await watchWallet(page);
  await openView(page, "payments");
  await page.locator("#link-amount").fill("100");
  await page.locator("#link-label").fill("Ana");
  await page.locator("#link-coin").selectOption("XMR");
  await page.locator("#link-form button[type=submit]").click();
  await expect(page.locator("#result-url")).toContainText("/pay#");
  const address = moneroAddressAt(watch, Number(await page.locator("#result-index").innerText()), true);

  // $100 at $400 each.
  world.payMonero(address, XMR / 4n);
  await openView(page, "activity");
  const refresh = async (): Promise<void> => {
    await page.locator("#refresh").click();
    await expect(page.locator("#refresh")).toBeEnabled({ timeout: 60_000 });
  };
  await refresh();
  await expect(page.locator("#invoice-table")).toContainText("Payment seen", { timeout: 60_000 });
  world.mineMonero();
  world.mineMonero();
  await refresh();
  await expect(page.locator("#invoice-table")).toContainText("Paid", { timeout: 60_000 });
  await expect(page.locator("#history-table")).toContainText("0.25 XMR");
  await fits(page);
  expect(world.unknown).toEqual([]);
});

test("money its sender locked is not taken for a payment", async ({ page, world }) => {
  test.setTimeout(120_000);
  await watchWallet(page);
  await openView(page, "payments");
  await page.locator("#link-amount").fill("100");
  await page.locator("#link-label").fill("Ana");
  await page.locator("#link-coin").selectOption("XMR");
  await page.locator("#link-form button[type=submit]").click();
  await expect(page.locator("#result-url")).toContainText("/pay#");
  world.payMonero(moneroAddressAt(watch, Number(await page.locator("#result-index").innerText()), true), XMR / 4n, { unlock: 9_000_000n });
  world.mineMonero();
  world.mineMonero();
  await openView(page, "activity");
  await page.locator("#refresh").click();
  await expect(page.getByText("locked by its sender")).toBeVisible({ timeout: 60_000 });
  await expect(page.locator("#invoice-table")).not.toContainText("Paid");
});

test("the checkout says it cannot see a Monero payment, and checks a proof", async ({ page, world }) => {
  await page.clock.install();
  await page.goto(link(5));
  await expect(page.locator("#due-amount")).toContainText("0.25 XMR");
  await expect(page.locator("#watch-status")).toContainText("this page cannot see yours");
  await expect(page.locator("#open-wallet")).toHaveAttribute("href", new RegExp(`^monero:${moneroAddressAt(watch, 5, true)}\\?tx_amount=0\\.25&recipient_name=Ana&tx_description=XMR-5$`));
  await fits(page);
  const sent = world.payMonero(moneroAddressAt(watch, 5, true), XMR / 4n);
  await page.locator("#proof summary").click();
  await page.locator("#proof-id").fill(sent.id);
  await page.locator("#proof-key").fill(`${"11".repeat(31)}01`);
  await page.locator("#proof-check").click();
  await expect(page.locator("#proof-error")).toContainText("do not show a payment to this address");
  await page.locator("#proof-key").fill(sent.senderKey);
  await page.locator("#proof-check").click();
  await expect(page.locator("#done-title")).toHaveText("Payment seen");

  // The page looks again by itself, and so does one that is opened later.
  await page.goto("about:blank");
  await page.goto(link(5));
  await expect(page.locator("#done-title")).toHaveText("Payment seen");
  await page.clock.runFor(61_000);
  await expect(page.locator("#done-title")).toHaveText("Payment seen");
  world.mineMonero();
  await page.clock.runFor(61_000);
  await expect(page.locator("#done-title")).toHaveText("Payment proven");
  await page.goto("about:blank");
  await page.goto(link(5));
  await expect(page.locator("#done-title")).toHaveText("Payment proven");
  await expect(page.locator("#done-link")).toHaveAttribute("href", `https://xmrchain.net/tx/${sent.id}`);
});

test("a proof of too little says how much is missing, in Spanish too", async ({ page, world }) => {
  await page.goto(link(6, { language: "es" }));
  await expect(page.locator("#watch-status")).toContainText("esta página no puede ver el suyo");
  const sent = world.payMonero(moneroAddressAt(watch, 6, true), XMR / 5n);
  world.mineMonero();
  await page.locator("#proof summary").click();
  await page.locator("#proof-id").fill(sent.id);
  await page.locator("#proof-key").fill(sent.senderKey);
  await page.locator("#proof-check").click();
  await expect(page.locator("#watch-status")).toContainText("Envíe los 0.05 XMR restantes");
});

test("a Monero address pasted on the request page makes a link that pays it", async ({ page }) => {
  await page.goto(`${SITE}/request`);
  const address = moneroAddressAt(watch, 0, true);
  const field = page.getByLabel("Wallet address").first();
  await field.fill(address.replace(/.$/, (end) => (end === "1" ? "2" : "1")));
  await field.blur();
  await expect(page.getByText("not a valid Monero address")).toBeVisible();
  await field.fill(address);
  await field.blur();
  await expect(page.getByText("Monero").first()).toBeVisible();
  await page.locator("#req-name").fill("Ana");
  await page.locator("#req-amount").fill("40");
  await page.locator("#req-submit:visible, #bar-submit:visible").first().click();
  await expect(page.locator("#result-url")).toContainText("/pay#");
  await fits(page);
});

test("the 25 words are shown only for the right phrase, and hidden again", async ({ page }) => {
  await watchWallet(page);
  await openView(page, "keys");
  await expect(page.locator("#key-facts")).toContainText(moneroAddressAt(watch, 0, true));
  await page.locator("#xmr-more summary").click();
  await page.locator("#xmr-phrase").fill("abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about");
  await page.locator("#xmr-seed").click();
  await expect(page.locator("#xmr-error")).toContainText("do not open the Monero wallet watched here");
  await page.locator("#xmr-phrase").fill(PHRASE);
  await page.locator("#xmr-seed").click();
  await expect(page.locator("#xmr-words-list .phrase-word")).toHaveCount(25);
  await expect(page.locator("#xmr-phrase")).toHaveValue("");
  await fits(page);
  await page.locator("#xmr-hide").click();
  await expect(page.locator("#xmr-words-list .phrase-word")).toHaveCount(0);
});

test("a wallet from before Monero gains it from its own words", async ({ page }) => {
  await page.goto(`${CONSOLE}/`);
  await watchWallet(page);
  await openView(page, "keys");
  // Watches with public keys only, as a wallet connected before this did.
  await page.locator("#keys-replace").click();
  await page.locator("#confirm-ok").click();
  await page.locator('[data-connect-mode="keys"]').click();
  await page.locator("#connect-xmr").fill(SHOP);
  await page.locator("#connect-xmr-view").fill("00".repeat(32));
  await page.locator("#connect-done").click();
  await expect(page.locator("#connect-error")).toContainText("not a Monero address");
  await page.locator("#connect-xmr").fill(moneroAddressAt(watch, 0, true));
  await page.locator("#connect-xmr-view").fill(watch.view);
  await page.locator("#connect-done").click();
  await expect(page.locator('[data-step="protect"]')).toBeVisible();
});
