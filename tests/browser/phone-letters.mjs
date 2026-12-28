// The Android app with the phone's letters at their largest: nothing goes past the edge, on any screen. Needs a build made with
// --dev and an emulator or a phone with USB debugging. Run: node phone-letters.mjs [folder for photos]
import { adb, check, openApp, photo, sleep } from "./android.mjs";

const folder = process.argv[2];
const XPUB = "xpub6EF8jXqFeFEW5bwMU7RpQtHkzE4KJxcqJtvkCjJumzW8CPpacXkb92ek4WzLQXjL93HycJwTPUAcuNxCqFPKKU5m5Z2Vq4nCyh5CyPeBFFr";
const before = adb("shell", "settings", "get", "system", "font_scale");
adb("shell", "settings", "put", "system", "font_scale", "2.0");
try {
  const { page } = await openApp();
  const letters = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.textContent = "x".repeat(20);
    probe.style.cssText = "position:absolute;font:1rem monospace";
    document.body.append(probe);
    const { width } = probe.getBoundingClientRect();
    probe.remove();
    return width / 20;
  });
  check(`the page follows the phone's letter size (${letters.toFixed(1)} px a letter)`, letters > 14);
  const fits = async (name) => {
    await sleep(700);
    const past = await page.evaluate(() => {
      const edge = document.documentElement.clientWidth;
      const scrolls = (element) => { for (let at = element.parentElement; at; at = at.parentElement) if (/auto|scroll|hidden|clip/.test(getComputedStyle(at).overflowX)) return true; return false; };
      return [document.documentElement.scrollWidth > edge + 1 ? `page ${document.documentElement.scrollWidth} of ${edge}` : "", ...Array.from(document.querySelectorAll("body *")).filter((element) => element.checkVisibility() && element.getBoundingClientRect().right > edge + 1 && !scrolls(element)).slice(0, 4).map((element) => `${element.tagName.toLowerCase()}.${element.className} ${(element.textContent ?? "").trim().slice(0, 30)}`)].filter(Boolean);
    });
    check(`${name} fits ${past.join("; ")}`, past.length === 0);
    if (folder) photo(`${folder}/letters-${name.replace(/\W+/g, "-")}.png`);
  };
  await fits("first screen");
  const start = page.url();
  for (const path of ["/request", "/buy", "/swap"]) {
    await page.goto(new URL(path, start).href);
    await fits(path.slice(1));
  }
  await page.goto(start);
  await page.getByRole("button", { name: "Watch an existing wallet" }).click();
  await fits("connect");
  await page.locator("#connect-evm").fill(XPUB);
  await page.locator("#connect-done").click();
  await page.locator('input[name="protection"][value="device"]').check();
  await fits("protection");
  await page.locator("#protect-done").click();
  await page.locator("#total-value").waitFor();
  for (const view of ["overview", "treasury", "payments", "buy", "swap", "activity", "payouts", "keys", "settings", "help"]) {
    await page.locator("#menu").click();
    if (view === "overview") await fits("menu");
    await page.locator(`.nav [data-view-link="${view}"]`).click();
    await fits(view);
  }
} finally {
  adb("shell", "settings", "put", "system", "font_scale", before === "null" ? "1.0" : before);
}
process.exit();
