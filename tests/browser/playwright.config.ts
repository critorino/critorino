import { defineConfig, devices } from "@playwright/test";

const server = process.platform === "win32" ? "critorino-server.exe" : "critorino-server";
const off = { CRITORINO_CHECKOUT_BIND: "127.0.0.1" };

/** The console and the public site, both served by the real server, in every browser engine. */
export default defineConfig({
  testDir: ".",
  fullyParallel: true,
  retries: 0,
  workers: process.env["CI"] ? 2 : 4,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  projects: [
    { name: "chrome", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },
    { name: "safari", use: { ...devices["Desktop Safari"] } },
    { name: "iphone", use: { ...devices["iPhone 15"] } },
    { name: "android", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    { command: `"target/release/${server}" --no-browser`, cwd: "../..", url: "http://localhost:4801/api/health", reuseExistingServer: false, env: { PORT: "4801", CRITORINO_DATA: "", ...off } },
    { command: `"target/release/${server}" --no-browser`, cwd: "../..", url: "http://localhost:4802/", reuseExistingServer: false, env: { PORT: "4802", CRITORINO_CONSOLE: "off", CRITORINO_SITE: "on", CRITORINO_WEB_DIST: "apps/web/dist-site", ...off } },
  ],
});
