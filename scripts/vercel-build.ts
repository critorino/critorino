import { execSync } from "node:child_process";
import { cpSync, rmSync } from "node:fs";

const target = process.env["CRITORINO_VERCEL"] ?? "checkout";
if (target !== "checkout" && target !== "site") throw new Error(`CRITORINO_VERCEL must be checkout or site, got "${target}".`);
execSync(`npm run build:${target}`, { stdio: "inherit" });
rmSync("apps/web/dist-vercel", { recursive: true, force: true });
cpSync(target === "site" ? "apps/web/dist-site" : "apps/web/dist", "apps/web/dist-vercel", { recursive: true });
