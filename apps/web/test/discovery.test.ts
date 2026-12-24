import assert from "node:assert/strict";
import { test } from "node:test";

import { buildIndex, searchSite, wantsMarkdown, wordsOf, type Section } from "../../../packages/core/src/site-search.ts";
import { changed, fingerprint } from "../../../scripts/indexnow.ts";
import { sectionsOf } from "../site-agents.ts";

const section = (url: string, heading: string, text: string, translated = false): Section => ({ url, title: "Guide", heading, text, full: `${url}.md`, translated });

test("words are the same with accents, plurals and capitals", () => {
  assert.deepEqual(wordsOf("¿Cuánto cuesta un PAGO con tarjetas?"), ["cuanto", "cuesta", "pago", "tarjeta"]);
  assert.deepEqual(wordsOf("How do the fees of a card work"), ["fee", "card", "work"]);
});

test("the section about the question comes first, and a translation after its English page", () => {
  const index = buildIndex([section("/a", "Refunds", "Send the money back yourself."), section("/b", "Fees", "A card payment has one fee."), section("/es/b", "Fees", "A card payment has one fee.", true)]);
  const order = Array.from(searchSite(index, "card fees").matchAll(/^## (\S+)/gm), (match) => match[1]);
  assert.deepEqual(order, ["/b", "/es/b"]);
  assert.match(searchSite(index, "toString __proto__"), /Nothing matches/);
});

test("a long section ends between lines and closes its code", () => {
  const page = { path: "/x", title: "X", summary: "", file: "docs/x.md", anchors: ["first"], searchable: true, translated: false, text: `# X\n\nIntro.\n\n## First\n\n\`\`\`ts\n${"const a = 1;\n".repeat(200)}\`\`\`\n` };
  const [intro, first] = sectionsOf(page, "https://x.test");
  assert.equal(intro?.text, "Intro.");
  assert.equal(first?.url, "https://x.test/x#first");
  assert.ok((first?.text.length ?? 0) < 1000);
  assert.equal((first?.text.match(/^```/gm) ?? []).length, 2);
});

test("browsers get the page, and assistants that prefer Markdown get that", () => {
  for (const accept of ["text/markdown", "text/markdown, text/html;q=0.9, */*;q=0.1"]) assert.ok(wantsMarkdown(accept), accept);
  for (const accept of ["text/html,*/*;q=0.8", "*/*", "text/html, text/markdown;q=0.5", null]) assert.ok(!wantsMarkdown(accept), String(accept));
});

test("only pages whose words changed are reported to search engines", () => {
  const page = (script: string, words: string): string => fingerprint(`<html><script src="/assets/${script}"></script><p>${words}</p></html>`);
  assert.equal(page("a-1.js", "Same"), page("a-2.js", "Same"));
  assert.deepEqual(changed({ a: page("1", "New"), b: page("1", "Same") }, { a: page("1", "Old"), b: page("2", "Same"), gone: "x" }), ["a", "gone"]);
});
