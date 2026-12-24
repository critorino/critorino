// Translates and packages the WooCommerce plugin: npm run woocommerce. See integrations/woocommerce/README.md.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { zip } from "./archive.ts";

const ROOT = resolve(import.meta.dirname, "..");
const HOME = join(ROOT, "integrations/woocommerce");
const PLUGIN = join(HOME, "critorino");

const files = (folder: string): string[] => readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)]));
const slashes = (path: string): string => path.replace(/\\/g, "/");

/** Every text the plugin can show, with where it is. */
export function texts(): Map<string, string> {
  const found = new Map<string, string>();
  for (const file of files(PLUGIN).filter((name) => name.endsWith(".php"))) {
    const source = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
    for (const match of source.matchAll(/\b(?:__|esc_html__|esc_html_e|esc_attr__)\(\s*'((?:[^'\\]|\\.)*)',\s*'critorino'\s*\)/g)) {
      found.set(match[1]!.replace(/\\(['\\])/g, "$1"), slashes(relative(PLUGIN, file)));
    }
  }
  const header = readFileSync(join(PLUGIN, "critorino.php"), "utf8");
  for (const field of ["Plugin Name", "Description"]) found.set(new RegExp(`^ \\* ${field}: (.*)$`, "m").exec(header)?.[1]?.trim() ?? "", "critorino.php");
  return found;
}

const values = (text: string): string => (text.match(/%(?:\d\$)?[sd]/g) ?? []).sort().join();

/** What is missing, left over or carries other values. Empty when the translation is complete. */
export function problems(english: Iterable<string>, spanish: Record<string, string>): string[] {
  const all = new Set(english);
  return [
    ...[...all].filter((text) => !spanish[text]).map((text) => `no Spanish: ${text}`),
    ...Object.keys(spanish).filter((text) => !all.has(text)).map((text) => `not used any more: ${text}`),
    ...Object.entries(spanish).filter(([text, translated]) => values(text) !== values(translated)).map(([text]) => `other values: ${text}`),
  ];
}

const HEAD = "MIME-Version: 1.0\nContent-Type: text/plain; charset=UTF-8\nContent-Transfer-Encoding: 8bit\nLanguage: es_ES\nPlural-Forms: nplurals=2; plural=n != 1;\n";

/** The compiled form WordPress reads: https://www.gnu.org/software/gettext/manual/html_node/MO-Files.html */
export function mo(translations: Record<string, string>): Buffer {
  const entries = Object.entries({ "": HEAD, ...translations }).map(([from, to]) => [Buffer.from(from), Buffer.from(to)] as const).sort(([a], [b]) => Buffer.compare(a, b));
  const tables = 28 + entries.length * 16;
  const head = Buffer.alloc(tables);
  [0x950412de, 0, entries.length, 28, 28 + entries.length * 8, 0, tables].forEach((value, position) => head.writeUInt32LE(value, position * 4));
  const bodies: Buffer[] = [];
  let offset = tables;
  for (const side of [0, 1] as const) entries.forEach((entry, position) => {
    const at = 28 + (side * entries.length + position) * 8;
    head.writeUInt32LE(entry[side].length, at);
    head.writeUInt32LE(offset, at + 4);
    bodies.push(entry[side], Buffer.from([0]));
    offset += entry[side].length + 1;
  });
  return Buffer.concat([head, ...bodies]);
}

function po(english: Map<string, string>, spanish: Record<string, string> | null): string {
  const quoted = (text: string): string => JSON.stringify(text);
  const head = `msgid ""\nmsgstr ""\n${HEAD.replace("Language: es_ES\n", spanish ? "Language: es_ES\n" : "").trimEnd().split("\n").map((line) => `"${line}\\n"`).join("\n")}\n`;
  return `${head}\n${[...english].map(([text, file]) => `#: ${file}\nmsgid ${quoted(text)}\nmsgstr ${quoted(spanish?.[text] ?? "")}\n`).join("\n")}`;
}

export function build(out: string, seconds: number): string {
  const english = texts();
  const spanish = JSON.parse(readFileSync(join(HOME, "es.json"), "utf8")) as Record<string, string>;
  const wrong = problems(english.keys(), spanish);
  if (wrong.length) throw new Error(`integrations/woocommerce/es.json:\n  ${wrong.join("\n  ")}`);
  const languages = join(PLUGIN, "languages");
  mkdirSync(languages, { recursive: true });
  writeFileSync(join(languages, "critorino.pot"), po(english, null));
  writeFileSync(join(languages, "critorino-es_ES.po"), po(english, spanish));
  writeFileSync(join(languages, "critorino-es_ES.mo"), mo(spanish));
  const source = readFileSync(join(PLUGIN, "critorino.php"), "utf8");
  const version = /^ \* Version: (\S+)/m.exec(source)?.[1];
  const said = [/CRITORINO_VERSION', '([^']+)'/.exec(source)?.[1], /^Stable tag: (\S+)/m.exec(readFileSync(join(PLUGIN, "readme.txt"), "utf8"))?.[1]];
  if (!version || said.some((other) => other !== version)) throw new Error(`The plugin says it is version ${version}, ${said.join(" and ")}.`);
  const name = `critorino-woocommerce-${version}.zip`;
  mkdirSync(out, { recursive: true });
  const text = /\.(php|txt|js|svg|po|pot)$|LICENSE$/;
  writeFileSync(join(out, name), zip(files(PLUGIN).map((file) => {
    const data = readFileSync(file);
    return { path: `critorino/${slashes(relative(PLUGIN, file))}`, data: text.test(file) ? Buffer.from(data.toString("utf8").replace(/\r\n/g, "\n")) : data };
  }), seconds));
  return name;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) console.log(build(join(ROOT, "release"), Math.floor(Date.now() / 1000)));
