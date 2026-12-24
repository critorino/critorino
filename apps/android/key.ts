// The key that signs the Android app. `npm run android:key` makes it, once. See docs/android/README.md.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";

export const KEY_FILE = resolve(process.env["CRITORINO_KEYSTORE"] ?? join(homedir(), "critorino-keys", "critorino-android.keystore"));
export const PASSWORD = "CRITORINO_KEYSTORE_PASSWORD";
const MIN_LENGTH = 12;
const ALIAS = "critorino";

export const canAsk = (): boolean => Boolean(process.stdin.isTTY);

/** Reads a line without showing it. */
export function askSecret(question: string): Promise<string> {
  if (!canAsk()) return Promise.reject(new Error(`Run this in a terminal window, or set ${PASSWORD}.`));
  process.stdout.write(question);
  const silent = new Writable({ write: (_chunk, _encoding, done) => done() });
  const lines = createInterface({ input: process.stdin, output: silent, terminal: true });
  return new Promise((done) => lines.question("", (answer) => {
    lines.close();
    process.stdout.write("\n");
    done(answer);
  }));
}

/** The password travels in the environment, because other programs can read a command line. */
export function keytool(java: string, args: string[], file: string, password: string): Buffer {
  return execFileSync(join(java, "bin", process.platform === "win32" ? "keytool.exe" : "keytool"), [...args, "-keystore", file, "-alias", ALIAS, "-storepass:env", PASSWORD], { env: { ...process.env, [PASSWORD]: password }, stdio: ["ignore", "pipe", "pipe"] });
}

/** Asks until the password opens the key, so a slip is known at once and not after building everything. */
export async function passwordFor(java: string, file: string, ask = askSecret): Promise<string> {
  for (let tries = 1; ; tries += 1) {
    const password = await ask(tries === 1 ? "Password of the app's signing key (it stays hidden while you type): " : "Again: ");
    try {
      keytool(java, ["-exportcert"], file, password);
      console.log("Right. Building everything now, about five minutes.");
      return password;
    } catch (error) {
      if (!/password/i.test(String((error as { stdout?: Buffer }).stdout))) throw error;
      if (tries === 5) throw new Error("That password does not open the key. Nothing was built.");
      console.log("That password does not open the key.");
    }
  }
}

export function makeKey(java: string, file: string, password: string, name: string): string {
  keytool(java, ["-genkeypair", "-storetype", "PKCS12", "-keyalg", "RSA", "-keysize", "4096", "-validity", "10000", "-dname", `CN=${name}`], file, password);
  return createHash("sha256").update(keytool(java, ["-exportcert"], file, password)).digest("hex");
}

async function newPassword(): Promise<string> {
  for (;;) {
    const first = await askSecret(`Choose a password, ${MIN_LENGTH} characters or more (it stays hidden while you type): `);
    if (first.length < MIN_LENGTH) console.log("Too short.");
    else if (first !== await askSecret("The same password again: ")) console.log("They are not the same. Start over.");
    else return first;
  }
}

function stop(reason: string): never {
  console.error(reason);
  process.exit(1);
}

if (import.meta.main) {
  const java = process.env["JAVA_HOME"] ?? stop("Set JAVA_HOME to a JDK, version 17 or newer.");
  if (!canAsk()) stop("Run this in a terminal window, so it can ask for a password.");
  if (existsSync(KEY_FILE)) stop(`There is already a key at ${KEY_FILE}. A second one could not update the app, so nothing was changed.`);
  const fromHere = relative(resolve(import.meta.dirname, "../.."), KEY_FILE);
  if (!fromHere.startsWith("..") && !isAbsolute(fromHere)) stop("Keep the key outside this folder, so it is never uploaded with the code.");
  mkdirSync(dirname(KEY_FILE), { recursive: true });
  const print = makeKey(java, KEY_FILE, await newPassword(), "Critorino");
  writeFileSync(join(dirname(KEY_FILE), "critorino-android-fingerprint.txt"), `${print}\n`);
  console.log(`
Done. Your key is ${KEY_FILE}

Now, before anything else:
  1. Copy that file to two places outside this computer, such as two USB sticks.
  2. Write the password on paper, and keep it away from the copies.
Lose either one and the app can never be updated. Anyone with both can publish a fake update.

Its public fingerprint, safe to share: ${print}`);
}
