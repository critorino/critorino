import { join } from "node:path";

/** Compilers write the folders of the computer that builds, with its user's name, into the program. These flags leave them out. */
export function withoutFolders(root: string): string {
  const cargo = process.env["CARGO_HOME"] ?? join(process.env["HOME"] ?? process.env["USERPROFILE"] ?? "", ".cargo");
  return `--remap-path-prefix=${root}=/critorino --remap-path-prefix=${cargo}=/cargo`;
}

export const flagsFor = (target: string): string => `CARGO_TARGET_${target.toUpperCase().replaceAll("-", "_")}_RUSTFLAGS`;
