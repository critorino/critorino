import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const LICENCE = /^(licen[cs]e|copying|notice)/i;

interface Part {
  name: string;
  licence: string;
  folder: string;
  /** The licence itself, when the folder holds more than one. */
  file?: string;
}

function crates(): Part[] {
  const metadata = JSON.parse(execFileSync("cargo", ["metadata", "--format-version", "1", "--features", "critorino-server/window"], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 })) as {
    packages: { id: string; name: string; version: string; license: string | null; manifest_path: string; source: string | null }[];
    resolve: { nodes: { id: string; deps: { pkg: string; dep_kinds: { kind: string | null }[] }[] }[] };
  };
  const nodes = new Map(metadata.resolve.nodes.map((node) => [node.id, node]));
  const used = new Set<string>();
  const queue = metadata.packages.filter((item) => item.name === "critorino-server").map((item) => item.id);
  while (queue.length) {
    const id = queue.pop()!;
    if (used.has(id)) continue;
    used.add(id);
    for (const { pkg, dep_kinds } of nodes.get(id)?.deps ?? []) if (dep_kinds.some(({ kind }) => kind === null)) queue.push(pkg);
  }
  return metadata.packages.filter((item) => used.has(item.id) && item.source).map((item) => ({ name: `${item.name} ${item.version}`, licence: item.license ?? "see text", folder: dirname(item.manifest_path) }));
}

function packages(): Part[] {
  const found = new Map<string, Part>();
  const visit = (folder: string): void => {
    const { dependencies = {} } = JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { dependencies?: Record<string, string> };
    const search = createRequire(join(folder, "package.json")).resolve.paths("x") ?? [];
    for (const name of Object.keys(dependencies)) {
      const target = search.map((path) => join(path, name)).find((path) => existsSync(join(path, "package.json")));
      if (!target) throw new Error(`${name} is not installed; run npm install.`);
      const { version, license } = JSON.parse(readFileSync(join(target, "package.json"), "utf8")) as { version: string; license?: string };
      if (found.has(`${name} ${version}`)) continue;
      if (!name.startsWith("@critorino/")) found.set(`${name} ${version}`, { name: `${name} ${version}`, licence: license ?? "see text", folder: target });
      visit(target);
    }
  };
  visit(join(ROOT, "apps/web"));
  return [...found.values()];
}

function fonts(): Part[] {
  const folder = join(ROOT, "apps/web/src/fonts");
  return readdirSync(folder).filter((file) => file.endsWith(".LICENSE.txt")).map((file) => ({ name: `${file.replace(".LICENSE.txt", "")} (font)`, licence: "OFL-1.1", folder, file }));
}

/** Work copied into the source and not installed as a package. */
const COPIED: readonly Part[] = [{ name: "Monero word list", licence: "BSD-3-Clause", folder: join(ROOT, "packages/chains/src"), file: "monero-words.LICENSE.txt" }];

export function thirdParty(): string {
  const texts = new Map<string, string[]>();
  const parts = [...packages(), ...crates(), ...fonts(), ...COPIED].sort((a, b) => a.name.localeCompare(b.name));
  for (const { name, folder, file: only } of parts) {
    for (const file of only ? [only] : readdirSync(folder).filter((entry) => LICENCE.test(entry))) {
      let text: string;
      try {
        text = readFileSync(join(folder, file), "utf8").replace(/\r\n/g, "\n").trim();
      } catch {
        continue;
      }
      texts.set(text, [...(texts.get(text) ?? []), name]);
    }
  }
  return [
    "Critorino is MIT licensed (see LICENSE). Its program files also contain the open-source work listed here.",
    "", ...parts.map(({ name, licence }) => `- ${name}: ${licence}`), "",
    ...[...texts].flatMap(([text, names]) => ["-".repeat(78), names.join(", "), "", text, ""]),
  ].join("\n");
}
