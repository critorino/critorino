/* Tells Bing, Yandex, Naver, Seznam and the other IndexNow engines which pages of the public site changed. Google does
   not take part. Run it after publishing the site: see docs/web/discovery.md.

   npm run indexnow             shows what would be sent
   npm run indexnow -- --send   sends it, and remembers it for the next time */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../", import.meta.url));
const DIST = `${ROOT}apps/web/dist-site/`;
const SENT = `${ROOT}.indexnow.json`;
const ENDPOINT = "https://api.indexnow.org/indexnow";

/** The words of a page. File names in it change with every build, so they do not count as a change. */
export const fingerprint = (html: string): string => createHash("sha256")
  .update(html.replace(/<(script|style)[\s\S]*?<\/\1>/g, "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
  .digest("hex").slice(0, 16);

export const changed = (now: Record<string, string>, before: Record<string, string>): string[] => [
  ...Object.keys(now).filter((url) => now[url] !== before[url]),
  ...Object.keys(before).filter((url) => !(url in now)),
];

async function main(): Promise<void> {
  const key = process.env["CRITORINO_INDEXNOW_KEY"] ?? "";
  if (!/^[0-9a-f]{32}$/.test(key) || !existsSync(`${DIST}${key}.txt`)) throw new Error("Build the site with CRITORINO_INDEXNOW_KEY set to 32 hexadecimal characters, and set it here too.");
  const urls = Array.from(readFileSync(`${DIST}sitemap.xml`, "utf8").matchAll(/<loc>([^<]+)<\/loc>/g), (match) => match[1] ?? "");
  const site = new URL(urls[0] ?? "");
  const now = Object.fromEntries(urls.map((url) => {
    const path = new URL(url).pathname;
    return [url, fingerprint(readFileSync(`${DIST}${path.endsWith("/") ? `${path.slice(1)}index` : path.slice(1)}.html`, "utf8"))];
  }));
  const list = changed(now, existsSync(SENT) ? JSON.parse(readFileSync(SENT, "utf8")) as Record<string, string> : {});
  if (!list.length) return console.log("No page changed since the last time.");
  console.log(list.join("\n"));
  if (!process.argv.includes("--send")) return console.log(`\n${list.length} pages would be sent. Add --send once the new site is live.`);
  const live = await fetch(`${site.origin}/${key}.txt`).then((answer) => (answer.ok ? answer.text() : ""), () => "");
  if (live.trim() !== key) throw new Error(`${site.origin}/${key}.txt does not answer with the key yet. Publish the site first.`);
  const answer = await fetch(ENDPOINT, { method: "POST", headers: { "content-type": "application/json; charset=utf-8" }, body: JSON.stringify({ host: site.host, key, urlList: list }) });
  if (answer.status !== 200 && answer.status !== 202) throw new Error(`IndexNow answered ${answer.status}.`);
  writeFileSync(SENT, `${JSON.stringify(now, null, 2)}\n`);
  console.log(`\nSent ${list.length} pages.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
