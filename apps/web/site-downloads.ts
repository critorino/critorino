import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

interface Download {
  system: "windows" | "linux" | "android";
  arch: "x64" | "arm64" | "any";
  kind: "exe" | "deb" | "tar.gz" | "apk";
  file: string;
  bytes: number;
  sha256: string;
}

export interface Release {
  version: string;
  /** Programs before this version have a known security problem, and say so. */
  safeFrom: string;
  downloads: Download[];
}

/** The list `npm run release` writes. Nothing is offered until it is copied next to the site's pages. */
export function readRelease(): Release | null {
  const path = resolve(process.env["CRITORINO_DOWNLOADS"] ?? resolve(import.meta.dirname, "site/downloads.json"));
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as Release) : null;
}

const megabytes = (bytes: number): string => `${(bytes / 1e6).toFixed(1)} MB`;

/** With `page` it opens the download page. Without, it is one more section of the home page. */
export function downloadSection(repository: string, release: Release | null, store: string, page = false): string {
  if (!repository) return "";
  const link = (file: string): string => `${repository}/releases/download/v${release!.version}/${file}`;
  const find = (system: Download["system"], kind: Download["kind"], arch: Download["arch"] = "x64"): Download | undefined =>
    release?.downloads.find((item) => item.system === system && item.kind === kind && item.arch === arch);
  const checksum = (items: Download[]): string => `<details class="more shelf-check"><summary>Checksum</summary>${items.map((item) => `<p><b>${item.file}</b><code>${item.sha256}</code></p>`).join("")}</details>`;
  const command = (text: string): string => `<div class="copy-row"><code>${text}</code><button class="copy" type="button" aria-label="Copy the command"></button></div>`;
  const steps = (body: string): string => `<details class="more shelf-check"><summary>How to install it</summary><div class="shelf-steps">${body}</div></details>`;
  const row = (system: string, icon: string, name: string, text: string, action: string, extra = ""): string => `<li class="shelf-row" id="${system}" data-system="${system}">
            <span class="ladder-icon" data-icon="${icon}"></span>
            <div class="shelf-copy"><h3>${name}</h3><p>${text}</p>${extra}</div>
            ${action}
          </li>`;
  const button = (item: Download, label: string): string => `<a class="button shelf-get" href="${link(item.file)}" aria-label="${label}">Download <span class="figure">${megabytes(item.bytes)}</span></a>`;

  const windows = find("windows", "exe");
  const deb = find("linux", "deb");
  const apk = find("android", "apk", "any");
  const tar = find("linux", "tar.gz");
  const others = [find("linux", "deb", "arm64"), find("linux", "tar.gz"), find("linux", "tar.gz", "arm64")].filter((item) => item !== undefined);
  const names: Record<string, string> = { "deb arm64": "Debian and Ubuntu on ARM", "tar.gz x64": "Any other Linux", "tar.gz arm64": "Any other Linux on ARM" };
  const rows = [
    windows ? row("windows", "frame", "Windows", "One file, nothing to install. It opens in its own window and says when a payment arrives.", button(windows, "Download for Windows"), `${steps("<p>Open the file. If Windows says that it protected your PC, choose More info, then Run anyway. You can keep the file wherever you like.</p>")}${checksum([windows])}`) : "",
    deb ? row("linux", "terminal", "Linux", "A package for Debian, Ubuntu and Mint. Open Critorino from your applications.", button(deb, "Download for Linux"), `<p class="shelf-more">${others.map((item) => `<a href="${link(item.file)}">${names[`${item.kind} ${item.arch}`]}</a>`).join("")}</p>${steps(`<p>On Debian, Ubuntu and Mint, from the folder where you saved it:</p>${command(`sudo apt install ./${deb.file}`)}${tar ? `<p>On any other Linux:</p>${command(`tar xzf ${tar.file} &amp;&amp; ./critorino-${release!.version}/critorino`)}` : ""}<p>Critorino opens in your browser. Close the program to stop it.</p>`)}${checksum([deb, ...others])}`) : "",
    store
      ? row("android", "phone", "Android", "From F-Droid, which builds it again from the public code. It signs on the phone.", `<a class="button shelf-get" href="${store}">Get it on F-Droid</a>`)
      : apk ? row("android", "phone", "Android", "Android asks you to allow installs from your browser the first time. It signs on the phone.", button(apk, "Download for Android"), `${steps("<ol><li>Open the file you downloaded.</li><li>If Android asks, allow your browser to install apps.</li><li>Press Install. Later versions go over this one and keep your wallet.</li></ol>")}${checksum([apk])}`)
      : row("android", "phone", "Android", "Coming to F-Droid, a store that builds apps from their public code.", '<span class="tag">Not published yet</span>'),
    row("server", "code", "Any computer or server", "From the code, with Node 24 and Rust. The same console, checkout and server, to change as you like.", `<a class="button shelf-get" href="${repository}#run-your-own-copy">Read the guide</a>`, steps(`${command(`git clone ${repository}.git &amp;&amp; cd critorino`)}${command("npm ci &amp;&amp; npm run build:web &amp;&amp; npm start")}<p>Then open localhost:3001 in your browser.</p>`)),
    page && release ? row("woocommerce", "store", "WooCommerce", "A plugin for your store. Customers pay your own wallet and each order moves by itself.", `<a class="button shelf-get" href="${link(`critorino-woocommerce-${release.version}.zip`)}">Get the plugin</a>`, '<p class="shelf-more"><a href="/guides/woocommerce-crypto-payments">How it works, step by step</a></p>') : "",
  ].filter(Boolean);

  const heading = page
    ? `<h1 id="download-heading">Get the app, or run your own copy</h1>
          <p>Critorino is open source. Start with the code if you want to know what you are opening: every file here is built from it.</p>`
    : `<h2 id="download-heading">Read the code, then run it</h2>
          <p>Critorino is open source. Everything below is built from the public repository, so you can read it, ask someone you trust to check it, or build your own copy.</p>`;
  return `<section class="band source${page ? " source-page" : ""}" id="download" aria-labelledby="download-heading">
      <div class="source-stage scheme-dark">
        <div class="source-copy">
          ${heading}
          <div class="hero-actions">
            <a class="button button-accent button-go" href="${repository}">See the code on GitHub</a>
            <a class="button button-ghost" href="${repository}/blob/main/docs/RELEASES.md">Build it yourself</a>
          </div>
        </div>
        <ul class="shelf">
          ${rows.join("\n          ")}
        </ul>
        ${windows ? '<p class="source-note">Windows warns about programs that few people have opened yet. Compare the checksum with the one on GitHub before you open it.</p>' : ""}
      </div>
    </section>`;
}

/** The names used in the commands that check a download. */
export function downloadNames(release: Release | null): { windows: string; linux: string } {
  const name = (kind: Download["kind"], fallback: string): string => release?.downloads.find((item) => item.kind === kind && item.arch === "x64")?.file ?? fallback;
  return { windows: name("exe", "critorino.exe"), linux: name("deb", "critorino.deb") };
}
