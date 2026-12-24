import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { newestNotes, safeFrom } from "../../../scripts/changelog.ts";

const NOTES = "# Changelog\n\n## 0.4.0\n\n- Faster.\n\n## 0.3.0\n\n### Security\n\n- A fix.\n\n## 0.2.0\n\n### Security\n\n- An older fix.\n\n## 0.1.0\n\nFirst.\n";

test("the newest version with a security part is the oldest safe one", () => {
  assert.equal(safeFrom(NOTES), "0.3.0");
  assert.equal(safeFrom(NOTES.replace(/\n/g, "\r\n")), "0.3.0");
  assert.equal(safeFrom(NOTES.replaceAll("### Security", "### Other")), "0.1.0");
  assert.throws(() => safeFrom("# Changelog\n"));
});

test("the change log starts with the version about to be released", () => {
  const { version } = JSON.parse(readFileSync(new URL("../../../package.json", import.meta.url), "utf8")) as { version: string };
  assert.equal(newestNotes(readFileSync(new URL("../../../CHANGELOG.md", import.meta.url), "utf8")), version);
});
