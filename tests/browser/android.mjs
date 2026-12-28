// Helpers to drive the Android app: its web screen through the browser tools, and its own screens by reading and tapping them.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

import { _android as android } from "@playwright/test";

import { World } from "./world.ts";

export const APP = "com.critorino.app";
const ADB = `${process.env.ANDROID_HOME}/platform-tools/adb`;
export const adb = (...command) => execFileSync(ADB, command, { encoding: "utf8", maxBuffer: 1 << 26 }).trim();
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function check(what, passed) {
  console.log(`${passed ? "ok   " : "FAIL "} ${what}`);
  if (!passed) process.exitCode = 1;
}

export async function until(what, test, ms = 20_000) {
  let passed = false;
  for (const end = Date.now() + ms; !passed && Date.now() < end; await sleep(500)) passed = Boolean(await test());
  check(what, passed);
}

/** A slow emulator puts "System UI isn't responding" over everything, and that box takes the keys meant for the app. */
async function inFront() {
  for (let tries = 0; tries < 20; tries += 1) {
    const focus = adb("shell", "dumpsys", "window").split("\n").find((line) => line.includes("mCurrentFocus")) ?? "";
    if (focus.includes(APP)) return;
    const wait = focus.includes("Not Responding") && nodes().find((node) => node.text === "Wait");
    if (wait) adb("shell", "input", "tap", String(wait.x), String(wait.y));
    await sleep(1500);
  }
  throw new Error("The app is not in front. Is the phone locked?");
}

/** Starts the app, from nothing unless told to keep what it had, and gives it a make-believe internet. */
export async function openApp({ keep = false } = {}) {
  if (keep) adb("shell", "am", "force-stop", APP);
  else adb("shell", "pm", "clear", APP);
  adb("shell", "pm", "grant", APP, "android.permission.POST_NOTIFICATIONS");
  adb("shell", "am", "start", "-n", `${APP}/.MainActivity`);
  await sleep(4000);
  const world = new World();
  const { page, detach } = await attach(world);
  await page.reload();
  await inFront();
  return { page, world, detach };
}

/** Puts the make-believe internet around the pages that the app has open now, and those it opens later. */
export async function attach(world) {
  const [device] = await android.devices();
  const follow = async (view) => {
    const page = await view.page();
    await world.install(page.context());
    return page;
  };
  const page = await follow(await device.webView({ pkg: APP }));
  // The app's watcher is a second page, opened when there is something to wait for.
  device.on("webview", (view) => void follow(view).then((other) => console.log("note  another page opened:", other.url())).catch(() => {}));
  return { page, detach: () => device.close() };
}

function nodes() {
  try {
    adb("shell", "uiautomator", "dump", "/sdcard/u.xml");
  } catch {
    return []; // The phone sometimes ends this tool of its own. Whoever asked looks again.
  }
  return Array.from(adb("shell", "cat", "/sdcard/u.xml").matchAll(/<node [^>]*>/g), ([tag]) => {
    const get = (name) => new RegExp(`${name}="([^"]*)"`).exec(tag)?.[1] ?? "";
    const [x1 = 0, y1 = 0, x2 = 0, y2 = 0] = (get("bounds").match(/\d+/g) ?? []).map(Number);
    return { text: (get("text") || get("content-desc")).replace(/&#10;/g, "\n").replace(/&amp;/g, "&"), type: get("class"), x: (x1 + x2) >> 1, y: (y1 + y2) >> 1 };
  });
}

/** What the phone shows now, outside the web screen too. */
export const shown = () => nodes().map((node) => node.text).filter(Boolean).join("\n");

const down = () => adb("shell", "input", "swipe", "540", "1600", "540", "900", "250");

export async function tap(text, kind = "") {
  for (let tries = 0; tries < 8; tries += 1) {
    const node = nodes().find((entry) => entry.text === text && entry.type.endsWith(kind));
    if (node) return void adb("shell", "input", "tap", String(node.x), String(node.y));
    if (tries > 1) down();
    await sleep(700);
  }
  throw new Error(`"${text}" is not on the screen:\n${shown()}`);
}

/** Types into the field with that name on one of the app's own screens. */
export async function type(name, text) {
  await tap(name, "EditText");
  await sleep(400);
  adb("shell", "input", "text", text.replace(/ /g, "%s"));
  await sleep(400);
}

export function photo(path) {
  writeFileSync(path, execFileSync(ADB, ["exec-out", "screencap", "-p"], { maxBuffer: 1 << 26 }));
}

/** Touches the emulator's fingerprint sensor with the finger that number was given when it was added in Settings. */
export async function finger(number) {
  adb("emu", "finger", "touch", String(number));
  await sleep(500);
  adb("emu", "finger", "remove");
  await sleep(1200);
}
