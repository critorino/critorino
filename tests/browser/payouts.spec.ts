import type { Page } from "@playwright/test";
import { verifyTypedData } from "ethers";

import { CONSOLE, FIRST, PHRASE, SHOP, expect, fits, openView, test, watchWallet } from "./helpers.ts";
import { AUTHORIZATION, USDC_BASE, type World } from "./world.ts";

const LUIS = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";
const MARIA = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

const paid = (world: World): [string, bigint][] => world.sent.filter((entry) => entry.token === USDC_BASE).map((entry) => [entry.recipient, entry.amount]);

async function start(page: Page, world: World): Promise<void> {
  test.setTimeout(120_000);
  world.give("BASE", FIRST, 5_000_000_000n, USDC_BASE);
  world.give("BASE", FIRST, 10n ** 17n);
  await watchWallet(page);
  await expect(page.locator("#total-value")).toContainText("5,400", { timeout: 40_000 });
  await openView(page, "payouts");
  await expect(page.locator("#payout-network")).toHaveValue("BASE");
  await expect(page.locator("#payout-asset")).toHaveValue("USDC");
}

async function check(page: Page): Promise<void> {
  await page.locator("#payout-phrase").fill(PHRASE);
  await page.locator("#payout-check").click();
}

test("a list pasted from a spreadsheet pays each person once, for exactly their amount", async ({ page, world }) => {
  await start(page, world);
  await page.locator("#payout-people").fill(`Address\tAmount\tName\n${SHOP}\t1200.50\tAna Lopez\n${LUIS}\t800\tLuis\n${MARIA}\t35.25\tMaria`);
  await expect(page.locator("#payout-total")).toContainText("3 people, 2035.75 USDC, about $2,035.75");
  await check(page);
  await expect(page.locator("#payout-plan")).toContainText("Ready", { timeout: 40_000 });
  await expect(page.locator("#payout-plan")).toContainText("Fees: at most");
  await fits(page);
  expect(paid(world)).toEqual([]);
  await page.locator("#payout-send").click();
  await expect(page.locator("#confirm-body")).toContainText("Pay 2035.75 USDC to 3 people on Base");
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#payout-runs")).toContainText("3 of 3 paid", { timeout: 60_000 });
  expect(paid(world)).toEqual([[SHOP, 1_200_500_000n], [LUIS, 800_000_000n], [MARIA, 35_250_000n]]);
  await expect(page.locator("#payout-phrase")).toHaveValue("");

  // The same list again on the same day.
  await check(page);
  await expect(page.locator("#payout-again")).toContainText("3 of these people were paid the same amount", { timeout: 40_000 });
});

test("while people are being paid the console neither locks nor opens in another tab", async ({ page, context, world }) => {
  test.setTimeout(150_000);
  const passphrase = "four plain words here";
  world.give("BASE", FIRST, 5_000_000_000n, USDC_BASE);
  world.give("BASE", FIRST, 10n ** 17n);
  await page.clock.install();
  await watchWallet(page, passphrase);
  await expect(page.locator("#total-value")).toContainText("5,400", { timeout: 40_000 });
  await openView(page, "payouts");
  await page.locator("#payout-people").fill(`${SHOP}, 100, Ana\n${LUIS}, 200, Luis`);
  await check(page);
  await expect(page.locator("#payout-send")).toBeEnabled({ timeout: 40_000 });
  let go = (): void => {};
  world.waits = new Promise((resolve) => { go = resolve; });
  await page.locator("#payout-send").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#payout-plan")).toContainText("Sending");

  const second = await context.newPage();
  const open = async (): Promise<void> => {
    await second.locator("#unlock-pass").fill(passphrase);
    await second.getByRole("button", { name: "Unlock", exact: true }).click();
  };
  await second.goto(`${CONSOLE}/#payouts`);
  await open();
  await expect(second.locator("#elsewhere-text")).toContainText("sending money there", { timeout: 30_000 });
  await page.clock.fastForward("20:00");
  await expect(page.locator("#shell")).toBeVisible();

  // Twenty minutes later the first answer has been given up on, so that line may or may not have been paid.
  go();
  const outcome = /1 of 2 paid1 line may have been paid/;
  await expect(page.locator("#payout-runs")).toContainText(outcome, { timeout: 60_000 });
  await second.getByRole("button", { name: "Use it here" }).click();
  await open();
  await expect(second.locator("#payout-runs")).toContainText(outcome, { timeout: 30_000 });
  await expect(page.locator("#shell")).toBeHidden();
  expect(paid(world)).toEqual([[SHOP, 100_000_000n], [LUIS, 200_000_000n]]);
});

test("a list with a mistake is not sent, and says which line", async ({ page, world }) => {
  await start(page, world);
  await page.locator("#payout-people").fill(`${SHOP}, 1.250,00, Ana\n${LUIS}, 800\n${LUIS.toLowerCase()}, 5`);
  await expect(page.locator("#payout-problems li")).toHaveText([/Line 1 has more than one number/, /Line 3 repeats the address of line 2/]);
  await check(page);
  await expect(page.locator("#payout-error")).toContainText("Line 1");
  await page.locator("#payout-people").fill(`${SHOP}, 9000`);
  await check(page);
  await expect(page.locator("#payout-error")).toContainText("holds 5000 USDC and the list adds up to 9000");
  await expect(page.locator("#payout-send")).toBeDisabled();
  expect(world.sent).toEqual([]);
});

test("a transfer whose answer is lost is never offered for sending again", async ({ page, world }) => {
  await start(page, world);
  await page.locator("#payout-people").fill(`${SHOP}, 10, Ana\n${LUIS}, 20, Luis\n${MARIA}, 30, Maria`);
  await check(page);
  await expect(page.locator("#payout-send")).toBeEnabled({ timeout: 40_000 });
  world.loseAnswerTo = LUIS;
  world.refuse = MARIA;
  await page.locator("#payout-send").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#payout-runs")).toContainText("1 of 3 paid", { timeout: 90_000 });
  await expect(page.locator("#payout-plan")).toBeEmpty();
  await expect(page.locator("#payout-runs")).toContainText("1 line may have been paid: no answer came back");
  await page.getByRole("button", { name: /Prepare the people/ }).click();
  await expect(page.locator("#payout-people")).toHaveValue(`${MARIA}, 30, Maria`);
  await expect(page.locator("#payout-runs")).toContainText("does not have enough of the network's own coin");
});

test("a saved list says when it is due and moves to the next month once paid", async ({ page, world }) => {
  await start(page, world);
  await page.locator("#payout-people").fill(`${SHOP}, 100, Ana`);
  await page.getByText("Keep this list and repeat it").click();
  await page.locator("#payout-name").fill("Team");
  await page.locator("#payout-every").selectOption("month");
  await page.locator("#payout-next").fill("2026-01-31");
  await page.locator("#payout-save").click();
  await expect(page.locator("#payout-lists")).toContainText("Due now");
  await openView(page, "overview");
  await expect(page.locator("#overview-due")).toContainText("Team is due since 2026-01-31");
  await openView(page, "payouts");
  await page.getByRole("button", { name: "Open Team" }).click();
  await check(page);
  await expect(page.locator("#payout-send")).toBeEnabled({ timeout: 40_000 });
  await page.locator("#payout-send").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#payout-runs")).toContainText("Team", { timeout: 60_000 });
  await expect(page.locator("#payout-runs")).toContainText("1 of 1 paid", { timeout: 60_000 });
  await expect(page.locator("#payout-lists")).not.toContainText("Due now");
  const stored = await page.evaluate(() => localStorage.getItem("critorino.vault.v2") ?? "");
  expect(stored).not.toContain("Team");
});

/** Our service: keeps what it is sent and says so back. */
async function service(page: Page) {
  const got: Record<string, any>[] = [];
  const state = { got, refuse: "", keys: [] as string[] };
  const view = (body: Record<string, any>, position: number) => ({ id: `pyt_${position}`, name: body["name"], status: body["status"] ?? "scheduled", at: body["at"], people: body["payments"].length, total: "2000.5", stillToPay: "2000.5", coin: "USDC" });
  await page.route("https://api.critorino.com/**", async (route) => {
    const request = route.request();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*" };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    state.keys.push(request.headers()["authorization"] ?? "");
    if (request.method() === "GET") return route.fulfill({ headers, json: { data: got.map(view) } });
    if (request.method() === "DELETE") {
      const entry = got[Number(request.url().split("_").pop())]!;
      entry["status"] = "cancelled";
      return route.fulfill({ headers, json: {} });
    }
    if (state.refuse) return route.fulfill({ status: 403, headers, json: { error: { code: "license_required", message: state.refuse, hint: "See the prices with GET /api/v1/license." } } });
    got.push(request.postDataJSON());
    return route.fulfill({ status: 201, headers, json: view(got.at(-1)!, got.length - 1) });
  });
  return state;
}

const LIVE = `crt_live_${"a".repeat(48)}`;
const DOMAIN = { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC_BASE };

test("a list is signed for three months, and only signatures leave the console", async ({ page, world }) => {
  await start(page, world);
  const sent = await service(page);
  await page.locator("#payout-people").fill(`${SHOP}, 1200.50, Ana Lopez\n${LUIS}, 800, Luis`);
  await page.locator("#later summary").click();
  await page.locator("#later-day").fill("2027-10-31");
  await page.locator("#later-every").selectOption("month");
  await page.locator("#later-times").fill("3");
  await page.locator("#later-key").fill(LIVE);
  await fits(page);
  await page.locator("#later-sign").click();
  await expect(page.locator("#later-error")).toContainText("Enter the recovery phrase");
  await page.locator("#payout-phrase").fill(PHRASE);
  await page.locator("#later-sign").click();
  await expect(page.locator("#confirm-body")).toContainText("3 payouts of 2000.5 USDC each to 2 people on Base");
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#later-list")).toContainText("Signed", { timeout: 60_000 });
  await expect(page.locator("#later-list tbody tr")).toHaveCount(3);
  await fits(page);

  const days = sent.got.map((payout) => new Date(payout["at"]).toLocaleDateString("sv"));
  expect(days).toEqual(["2027-10-31", "2027-11-30", "2027-12-31"]);
  for (const payout of sent.got) {
    expect([payout["network"], payout["from"], payout["payments"].map((line: { to: string; amount: string; name: string }) => [line.to, line.amount, line.name])]).toEqual(["BASE", FIRST, [[SHOP, "1200.5", "Ana Lopez"], [LUIS, "800", "Luis"]]]);
    for (const line of payout["payments"]) {
      const payment = { to: line.to, value: String(Math.round(Number(line.amount) * 1e6)), after: Date.parse(payout["at"]) / 1000, before: Date.parse(payout["until"]) / 1000, nonce: line.nonce, signature: line.signature };
      expect(verifyTypedData(DOMAIN, AUTHORIZATION, { from: FIRST, to: payment.to, value: payment.value, validAfter: payment.after, validBefore: payment.before, nonce: payment.nonce }, payment.signature)).toBe(FIRST);
    }
  }
  expect(JSON.stringify(sent.got)).not.toMatch(/junk|private/i);
  expect(world.sent).toEqual([]);
  await expect(page.locator("#payout-phrase")).toHaveValue("");
  expect(await page.evaluate(() => localStorage.getItem("critorino.vault.v2") ?? "")).not.toContain("crt_live_");

  await page.getByRole("button", { name: "Cancel Payout" }).first().click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#later-list")).toContainText("Cancelled");
  expect(new Set(sent.keys)).toEqual(new Set([`Bearer ${LIVE}`]));
});

test("what cannot be scheduled is said before anything is signed", async ({ page, world }) => {
  await start(page, world);
  const sent = await service(page);
  await page.locator("#payout-people").fill(`${SHOP}, 10, Ana`);
  await page.locator("#later summary").click();
  await page.locator("#payout-phrase").fill(PHRASE);
  await page.locator("#later-sign").click();
  await expect(page.locator("#later-error")).toContainText("Paste the API key");
  await page.locator("#later-key").fill(`crt_test_${"b".repeat(48)}`);
  await page.locator("#later-sign").click();
  await expect(page.locator("#later-error")).toContainText("That is a practice key");
  await page.locator("#later-key").fill(LIVE);
  await page.locator("#later-sign").click();
  await expect(page.locator("#later-error")).toContainText("Choose the first day");
  await page.locator("#later-day").fill("2026-01-31");
  await page.locator("#later-sign").click();
  await expect(page.locator("#later-error")).toContainText("That moment has passed");
  sent.refuse = "Payouts for later come with a license.";
  await page.locator("#later-day").fill("2027-10-31");
  await page.locator("#later-sign").click();
  await page.locator("#confirm-ok").click();
  await expect(page.locator("#later-error")).toContainText("Payouts for later come with a license.", { timeout: 40_000 });
  expect(sent.got).toEqual([]);
  await page.locator("#payout-asset").selectOption("ETH");
  await expect(page.locator("#later-off")).toContainText("USDC on Base, Arbitrum and Polygon");
  await expect(page.locator("#later-form")).toBeHidden();
});
