import assert from "node:assert/strict";
import { test } from "node:test";

import { buttonSnippet, embedSnippet } from "../src/embed.ts";

const URL_ = "https://critorino.com/pay#to=base:0x927FcC1d1860E22448E7031cd74D47695178eADA&amount=25&name=Ana";

test("the pay button is a plain link with the payment URL, escaped", () => {
  const html = buttonSnippet(URL_, `Pay "$25" <now>`);
  assert.match(html, /^<a href="https:\/\/critorino\.com\/pay#to=base:0x927F[^"]*&amp;amount=25&amp;name=Ana" target="_blank" rel="noopener"/);
  assert.match(html, />Pay &quot;\$25&quot; &lt;now&gt;<\/a>$/);
  assert.doesNotMatch(html, /<script/);
});

test("the embed is an iframe of the checkout and refuses non-web links", () => {
  assert.match(embedSnippet(URL_, "Payment to Ana"), /^<iframe src="https:\/\/critorino\.com\/pay#[^"]+" title="Payment to Ana"/);
  assert.throws(() => embedSnippet("javascript:alert(1)"), /https/);
  assert.throws(() => buttonSnippet("data:text/html,x"), /https/);
});
