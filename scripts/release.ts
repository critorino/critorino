// Builds the downloadable programs into release/. See docs/RELEASES.md.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { canAsk, KEY_FILE, PASSWORD, passwordFor } from "../apps/android/key.ts";
import { ar, tarGz, type Entry } from "./archive.ts";
import { newestNotes, safeFrom } from "./changelog.ts";
import { thirdParty } from "./licences.ts";
import { flagsFor, withoutFolders } from "./paths.ts";
import { build as buildPlugin } from "./woocommerce.ts";

const ROOT = resolve(import.meta.dirname, "..");
const OUT = join(ROOT, "release");
const LINUX = [
  { target: "x86_64-unknown-linux-musl", arch: "x64", debian: "amd64" },
  { target: "aarch64-unknown-linux-musl", arch: "arm64", debian: "arm64" },
] as const;

interface Download {
  system: "windows" | "linux" | "android";
  arch: "x64" | "arm64" | "any";
  kind: "exe" | "deb" | "tar.gz" | "apk";
  file: string;
  bytes: number;
  sha256: string;
}

const read = (path: string): Buffer => readFileSync(join(ROOT, path));
const run = (program: string, args: readonly string[], env: Record<string, string> = {}): void => void execFileSync(program, args, { cwd: ROOT, stdio: "inherit", env: { ...process.env, ...env } });
const text = (value: string): Buffer => Buffer.from(value.replace(/\r\n/g, "\n"));

const version = (JSON.parse(read("package.json").toString()) as { version: string }).version;
const changelog = read("CHANGELOG.md").toString();
const others = {
  "CHANGELOG.md": newestNotes(changelog),
  "apps/server/Cargo.toml": /^version = "([^"]+)"/m.exec(read("apps/server/Cargo.toml").toString())?.[1],
  "integrations/woocommerce/critorino/critorino.php": /^ \* Version: (\S+)/m.exec(read("integrations/woocommerce/critorino/critorino.php").toString())?.[1],
  "apps/android/version.json": (JSON.parse(read("apps/android/version.json").toString()) as { name: string }).name,
};
for (const [file, other] of Object.entries(others)) if (other !== version) throw new Error(`${file} says ${other}, package.json says ${version}. Make them match.`);
const seconds = Number(process.env["SOURCE_DATE_EPOCH"] ?? execFileSync("git", ["log", "-1", "--format=%ct"], { cwd: ROOT, encoding: "utf8" }));

// Android accepts an update only from the key that signed the first version, so without that key there is no Android file.
const android = existsSync(KEY_FILE) && (process.env[PASSWORD] !== undefined || canAsk());
if (android) {
  const java = process.env["JAVA_HOME"];
  if (!java) throw new Error("Set JAVA_HOME to a JDK, version 17 or newer.");
  Object.assign(process.env, { CRITORINO_KEYSTORE: KEY_FILE, [PASSWORD]: process.env[PASSWORD] ?? await passwordFor(java, KEY_FILE) });
}

rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
run(process.execPath, [join(ROOT, "node_modules/vite/bin/vite.js"), "build", "apps/web", "--config", "apps/web/vite.config.ts"]);

const licence = text(read("LICENSE").toString());
const notices = text(thirdParty());
const downloads: Download[] = [];

function add(system: Download["system"], arch: Download["arch"], kind: Download["kind"], file: string, data: Buffer): void {
  writeFileSync(join(OUT, file), data);
  downloads.push({ system, arch, kind, file, bytes: data.length, sha256: createHash("sha256").update(data).digest("hex") });
}

function program(target: string, name: string): Buffer {
  const data = read(`target/${target}/release/${name}`);
  const user = process.env["USERPROFILE"] ?? process.env["HOME"];
  if (user && user.length > 5 && [user, user.replaceAll("\\", "/")].some((folder) => data.includes(folder))) throw new Error(`${name} for ${target} names a folder of this computer (${user}).`);
  return data;
}

if (process.platform === "win32") {
  run("cargo", ["build", "--release", "-p", "critorino-server", "--features", "window", "--target", "x86_64-pc-windows-msvc"], { [flagsFor("x86_64-pc-windows-msvc")]: `${withoutFolders(ROOT)} -C link-arg=/PDBALTPATH:%_PDB%` });
  add("windows", "x64", "exe", `critorino-${version}-windows-x64.exe`, program("x86_64-pc-windows-msvc", "critorino-server.exe"));
}

if (android) {
  run(process.execPath, [join(ROOT, "apps/android/build.ts")]);
  add("android", "any", "apk", `critorino-${version}-android.apk`, read(`apps/android/build/critorino-${version}.apk`));
} else console.log(`No Android file: its key (${KEY_FILE}) and password are needed. See docs/android/README.md.`);

const DESKTOP = text(`[Desktop Entry]
Type=Application
Name=Critorino
Comment=Get paid in crypto, straight to your own wallet
Comment[es]=Cobra en cripto, directo a tu billetera
Exec=/usr/bin/critorino
Icon=critorino
Terminal=true
Categories=Office;Finance;
Keywords=crypto;bitcoin;payments;invoice;
`);

for (const { target, arch, debian } of LINUX) {
  run("cargo", ["zigbuild", "--release", "-p", "critorino-server", "--features", "embedded", "--target", target], { [flagsFor(target)]: withoutFolders(ROOT) });
  const binary = program(target, "critorino-server");
  const folder = `critorino-${version}`;
  add("linux", arch, "tar.gz", `critorino-${version}-linux-${arch}.tar.gz`, tarGz([
    { path: `${folder}/critorino`, data: binary, mode: 0o755 },
    { path: `${folder}/LICENSE`, data: licence },
    { path: `${folder}/THIRD-PARTY.txt`, data: notices },
  ], seconds));

  const files: Entry[] = [
    { path: "./usr/bin/critorino", data: binary, mode: 0o755 },
    { path: "./usr/share/applications/critorino.desktop", data: DESKTOP },
    { path: "./usr/share/doc/critorino/THIRD-PARTY.txt", data: notices },
    { path: "./usr/share/doc/critorino/copyright", data: licence },
    { path: "./usr/share/icons/hicolor/512x512/apps/critorino.png", data: read("apps/web/public/icons/icon-512.png") },
    { path: "./usr/share/icons/hicolor/scalable/apps/critorino.svg", data: read("apps/web/public/favicon.svg") },
  ];
  const control = text(`Package: critorino
Version: ${version}
Architecture: ${debian}
Maintainer: Critorino contributors
Installed-Size: ${Math.ceil(files.reduce((sum, file) => sum + file.data.length, 0) / 1024)}
Recommends: xdg-utils
Section: utils
Priority: optional
Homepage: https://critorino.com
Description: Get paid in crypto, straight to your own wallet
 Runs the Critorino console on this computer and opens it in the browser.
 Watches your addresses, makes payment requests and signs transfers with a
 recovery phrase that never leaves the page. Open source, no account.
`);
  add("linux", arch, "deb", `critorino_${version}_${debian}.deb`, ar([
    { path: "debian-binary", data: text("2.0\n") },
    { path: "control.tar.gz", data: tarGz([{ path: "./control", data: control }], seconds) },
    { path: "data.tar.gz", data: tarGz(files, seconds) },
  ], seconds));
}

const plugin = buildPlugin(OUT, seconds);
const pluginSum = createHash("sha256").update(readFileSync(join(OUT, plugin))).digest("hex");
writeFileSync(join(OUT, "THIRD-PARTY.txt"), notices);
writeFileSync(join(OUT, "SHA256SUMS"), [...downloads, { sha256: pluginSum, file: plugin }].map(({ sha256, file }) => `${sha256}  ${file}\n`).join(""));
writeFileSync(join(OUT, "downloads.json"), `${JSON.stringify({ version, safeFrom: safeFrom(changelog), downloads }, null, 2)}\n`);
for (const { file, bytes, sha256 } of downloads) console.log(`${file}  ${(bytes / 1e6).toFixed(1)} MB  ${sha256.slice(0, 16)}...`);
