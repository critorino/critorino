// Android closes the pages of an app when memory runs out. The app must stay, and so must the watch for a payment.
// Needs a build made with --dev and an emulator or a phone with USB debugging. Run: node phone-memory.mjs
import { APP, adb, attach, check, openApp, shown, sleep, until } from "./android.mjs";
import { USDC_BASE } from "./world.ts";

const SHOP = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const notices = () => adb("shell", "dumpsys", "notification", "--noredact").split("\n").filter((line) => /android\.(title|text)=/.test(line)).join("\n");
const pid = () => { try { return adb("shell", "pidof", APP); } catch { return ""; } };
const watching = () => adb("shell", "dumpsys", "activity", "services", APP).includes("WatchService");
/** The two pages share one process, so losing it takes both. The browser tools keep looking at the lost page, so this asks the phone itself. */
async function loseThePages() {
  const port = adb("forward", "tcp:0", `localabstract:webview_devtools_remote_${pid()}`);
  const [view] = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(view.webSocketDebuggerUrl);
  await new Promise((resolve) => { socket.onopen = resolve; });
  socket.send(JSON.stringify({ id: 1, method: "Page.crash" }));
  await sleep(6000);
  adb("forward", "--remove", `tcp:${port}`);
}

const { page, world, detach } = await openApp();
await page.getByRole("link", { name: /Request a payment/ }).click();
await page.locator("#req-name").fill("Ana");
await page.locator(".wallet-input input").fill(SHOP);
await page.locator("#req-amount").fill("45");
await page.locator("#req-amount").press("Enter");
await page.locator("#link-result").waitFor();
await until("the watch starts", watching);
adb("shell", "input", "keyevent", "KEYCODE_HOME");
await sleep(3000);
const before = pid();
await loseThePages();
check("the app is still running after losing its pages", before !== "" && pid() === before);
check("and still watching", watching());
await detach();
await attach(world);
world.give("BASE", SHOP, 45_000_000n, USDC_BASE);
await until("the phone says the payment arrived", () => notices().includes("45 USDC arrived"), 200_000);

adb("shell", "am", "start", "-n", `${APP}/.MainActivity`);
await sleep(5000);
await until("coming back shows the app again, with the request", () => shown().includes("45"));
const open = pid();
await loseThePages();
check("losing them while the app is open does not close it", pid() === open);
await until("it draws itself again", () => shown().includes("45"));
process.exit();
