// Builds the Android app with the bare SDK tools. No Gradle, no Android Studio.
//
//   node apps/android/build.ts                 signs with a local test key made on first use, or with CRITORINO_KEYSTORE
//   node apps/android/build.ts --unsigned      leaves it unsigned, as F-Droid wants
//   node apps/android/build.ts --store         signed, for a store that tells people about new versions itself
//   node apps/android/build.ts --dev           allows screenshots of the phrase screen and web debugging; never publish
//
// Needs JAVA_HOME (17 or newer), ANDROID_HOME with build-tools, a platform and an NDK, and Rust with the
// Android targets. See docs/android/README.md.
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

import { decimalsFor, networksFor } from "../../packages/core/src/networks.ts";
import { askSecret, KEY_FILE, makeKey, PASSWORD } from "./key.ts";

const here = import.meta.dirname;
const root = resolve(here, "../..");
const out = join(here, "build");
const windows = process.platform === "win32";
const exe = (name: string): string => (windows ? `${name}.exe` : name);
const VERSION = JSON.parse(readFileSync(join(here, "version.json"), "utf8")) as { code: number; name: string };
const MIN_SDK = 26;
const ABIS = [
  { abi: "arm64-v8a", target: "aarch64-linux-android", clang: "aarch64-linux-android" },
  { abi: "armeabi-v7a", target: "armv7-linux-androideabi", clang: "armv7a-linux-androideabi" },
  { abi: "x86_64", target: "x86_64-linux-android", clang: "x86_64-linux-android" },
];

function need(name: string, fallback?: string): string {
  const value = process.env[name] ?? fallback;
  if (!value || !existsSync(value)) throw new Error(`Set ${name}.`);
  return value;
}

const newest = (folder: string): string => {
  const names = readdirSync(folder).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const last = names.at(-1);
  if (!last) throw new Error(`Nothing installed in ${folder}.`);
  return join(folder, last);
};

const own = process.env["CRITORINO_KEYSTORE"] !== undefined && !process.argv.includes("--unsigned");
if (own && !existsSync(KEY_FILE)) throw new Error(`No key at ${KEY_FILE}.`);
const password = own ? process.env[PASSWORD] ?? await askSecret("Password of the app's signing key: ") : "critorino-test";
const java = need("JAVA_HOME");
const sdk = need("ANDROID_HOME", process.env["LOCALAPPDATA"] && join(process.env["LOCALAPPDATA"], "Android/Sdk"));
const tools = newest(join(sdk, "build-tools"));
const platform = join(newest(join(sdk, "platforms")), "android.jar");
const ndk = process.env["ANDROID_NDK_HOME"] ?? newest(join(sdk, "ndk"));
const clangs = join(ndk, "toolchains/llvm/prebuilt", readdirSync(join(ndk, "toolchains/llvm/prebuilt"))[0]!, "bin");

const run = (command: string, args: string[], env: Record<string, string> = {}, cwd = root): void => {
  execFileSync(command, args, { cwd, stdio: "inherit", env: { ...process.env, JAVA_HOME: java, ...env } });
};
const jar = (tool: string, args: string[], env: Record<string, string> = {}): void => run(join(java, "bin", exe("java")), ["-cp", join(tools, "lib", tool === "d8" ? "d8.jar" : "apksigner.jar"), tool === "d8" ? "com.android.tools.r8.D8" : "com.android.apksigner.ApkSignerTool", ...args], env);
const filesIn = (folder: string, ending: string): string[] => readdirSync(folder, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(ending)).sort().map((name) => join(folder, name));

rmSync(out, { recursive: true, force: true });
for (const folder of ["gen", "classes", "dex", "assets", "res"]) mkdirSync(join(out, folder), { recursive: true });

console.log("pages");
run(process.execPath, [join(root, "node_modules/vite/bin/vite.js"), "build", "--mode", "app", "--logLevel", "warn"], {}, join(root, "apps/web"));
cpSync(join(root, "apps/web/dist-app"), join(out, "assets/www"), { recursive: true, filter: (name) => !/_headers$|_redirects$|_routes\.json$|registry\.json$/.test(name) });
const table = Object.fromEntries((["mainnet", "testnet"] as const).map((env) => [env, Object.fromEntries(networksFor(env).map((network) => [network.id, {
  label: network.label,
  kind: network.kind,
  chainId: network.chainId ?? 0,
  fee: { symbol: network.nativeAssets[0], decimals: decimalsFor(network, network.nativeAssets[0]!) },
  assets: Object.fromEntries([...network.nativeAssets.map((asset) => [asset, null] as const), ...Object.entries(network.tokens)].map(([asset, token]) => [asset, { token, decimals: decimalsFor(network, asset) }])),
}]))]));
writeFileSync(join(out, "assets/networks.json"), JSON.stringify(table));
// The copy from our site says when a new version is out. F-Droid does that itself, and marks apps that ask on their own.
if (!process.argv.includes("--unsigned") && !process.argv.includes("--store")) {
  const home = join(out, "assets/www/index.html");
  writeFileSync(home, readFileSync(home, "utf8").replace("</title>", `</title>\n  <meta name="critorino-app" content="${VERSION.name}" />`));
}
cpSync(join(here, "fonts"), join(out, "assets/fonts"), { recursive: true });

console.log("signing core");
for (const { abi, target, clang } of ABIS) {
  const linker = join(clangs, `${clang}${MIN_SDK}-clang${windows ? ".cmd" : ""}`);
  const key = target.toUpperCase().replaceAll("-", "_");
  const remap = `--remap-path-prefix=${root}=/critorino --remap-path-prefix=${process.env["CARGO_HOME"] ?? join(process.env["HOME"] ?? process.env["USERPROFILE"] ?? "", ".cargo")}=/cargo -C link-arg=-Wl,-z,max-page-size=16384`;
  run("cargo", ["build", "--quiet", "--release", "--locked", "-p", "critorino-core", "--target", target], { [`CARGO_TARGET_${key}_LINKER`]: linker, [`CARGO_TARGET_${key}_RUSTFLAGS`]: remap });
  mkdirSync(join(out, "package/lib", abi), { recursive: true });
  cpSync(join(root, "target", target, "release/libcritorino_core.so"), join(out, "package/lib", abi, "libcritorino_core.so"));
}

console.log("app");
cpSync(join(out, "assets"), join(out, "package/assets"), { recursive: true });
cpSync(join(here, "res"), join(out, "res"), { recursive: true });
const dev = process.argv.includes("--dev");
if (dev && process.argv.includes("--unsigned")) throw new Error("A development build must not be published.");
writeFileSync(join(out, "res/values/build.xml"), `<resources><bool name="dev">${dev}</bool></resources>`);
mkdirSync(join(out, "res/mipmap-xxxhdpi"), { recursive: true });
cpSync(join(root, "apps/web/public/icons/icon-192.png"), join(out, "res/mipmap-xxxhdpi/ic_launcher.png"));
run(join(tools, exe("aapt2")), ["compile", "--dir", join(out, "res"), "-o", join(out, "res.zip")]);
run(join(tools, exe("aapt2")), ["link", "-o", join(out, "base.apk"), "-I", platform, "--manifest", join(here, "AndroidManifest.xml"), "--java", join(out, "gen"), join(out, "res.zip"), "--min-sdk-version", String(MIN_SDK), "--target-sdk-version", "36", "--version-code", String(VERSION.code), "--version-name", VERSION.name]);
run(join(java, "bin", exe("javac")), ["-nowarn", "-Xlint:-options", "--release", "11", "-classpath", platform, "-d", join(out, "classes"), ...filesIn(join(here, "src"), ".java"), ...filesIn(join(out, "gen"), ".java")]);
jar("d8", ["--release", "--min-api", String(MIN_SDK), "--lib", platform, "--output", join(out, "dex"), ...filesIn(join(out, "classes"), ".class")]);
cpSync(join(out, "dex/classes.dex"), join(out, "package/classes.dex"));
run(join(java, "bin", exe("jar")), ["--update", "--no-manifest", "--date=2020-01-01T00:00:00Z", "--file", join(out, "base.apk"), "-C", join(out, "package"), "."]);
run(join(tools, exe("zipalign")), ["-p", "-f", "4", join(out, "base.apk"), join(out, "aligned.apk")]);

const name = `critorino-${VERSION.name}${dev ? "-dev" : ""}`;
if (process.argv.includes("--unsigned")) {
  renameSync(join(out, "aligned.apk"), join(out, `${name}-unsigned.apk`));
  console.log(join(out, `${name}-unsigned.apk`));
} else {
  const store = own ? KEY_FILE : join(here, "test.keystore");
  if (!existsSync(store)) makeKey(java, store, password, "Critorino test build");
  jar("apksigner", ["sign", "--ks", store, "--ks-key-alias", "critorino", "--ks-pass", `env:${PASSWORD}`, "--key-pass", `env:${PASSWORD}`, "--out", join(out, `${name}.apk`), join(out, "aligned.apk")], { [PASSWORD]: password });
  jar("apksigner", ["verify", "--min-sdk-version", String(MIN_SDK), join(out, `${name}.apk`)]);
  console.log(join(out, `${name}.apk`));
}
