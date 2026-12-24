import assert from "node:assert/strict";
import { test } from "node:test";

import { newerVersion } from "../src/updates.ts";

test("only a newer version is worth a notice", () => {
  assert.deepEqual(newerVersion("0.1.0", { version: "0.2.0", safeFrom: "0.1.0" }), { version: "0.2.0", urgent: false });
  assert.deepEqual(newerVersion("0.9.9", { version: "0.10.0", safeFrom: "0.1.0" }), { version: "0.10.0", urgent: false });
  for (const version of ["0.2.0", "0.1.9", "0.0.99"]) assert.equal(newerVersion("0.2.0", { version, safeFrom: "0.1.0" }), null, version);
});

test("a version with a known security problem is urgent, however many came after", () => {
  assert.equal(newerVersion("0.1.0", { version: "0.4.0", safeFrom: "0.2.1" })?.urgent, true);
  assert.equal(newerVersion("0.2.1", { version: "0.4.0", safeFrom: "0.2.1" })?.urgent, false);
});

test("an answer that is not a version is ignored, whatever it holds", () => {
  for (const version of ["", "2", "1.2", "1.2.3.4", "+1.2.3", "1.2.3-beta", "v9.9.9", "9.9.9 <b>", "999999.0.0", null, 7, {}]) {
    assert.equal(newerVersion("0.1.0", { version, safeFrom: "9.0.0" } as never), null, String(version));
  }
  assert.equal(newerVersion("0.1.0", { version: "0.2.0" } as never)?.urgent, false);
});
