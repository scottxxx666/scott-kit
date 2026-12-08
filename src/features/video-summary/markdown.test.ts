import { test } from "node:test";
import assert from "node:assert/strict";
import { firstHeading, parseTimestamp, renderMarkdown } from "./markdown.ts";

test("parseTimestamp handles HH:MM:SS, MM:SS and junk", () => {
  assert.equal(parseTimestamp("01:05:10"), 3910);
  assert.equal(parseTimestamp("05:10"), 310);
  assert.equal(parseTimestamp("abc"), null);
});

test("headings, paragraphs and lists", () => {
  const html = renderMarkdown("# T\n\n## S\n\nline one\nline two\n\n- a\n* b\n\n### H", "id");
  assert.equal(html, "<h1>T</h1>\n<h2>S</h2>\n<p>line one line two</p>\n<ul><li>a</li><li>b</li></ul>\n<h3>H</h3>");
});

test("escapes HTML", () => {
  const html = renderMarkdown('<script>alert("x")</script> & co', "id");
  assert.ok(!html.includes("<script>"));
  assert.match(html, /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; co/);
});

test("timestamps become links in headings and bullets", () => {
  const html = renderMarkdown("### [01:05:10] Title\n\n- see [05:10] here", "vid");
  assert.match(html, /<h3><a href="https:\/\/youtu\.be\/vid\?t=3910" target="_blank">\[01:05:10\]<\/a> Title<\/h3>/);
  assert.match(html, /<li>see <a href="https:\/\/youtu\.be\/vid\?t=310" target="_blank">\[05:10\]<\/a> here<\/li>/);
});

test("bold and code", () => {
  assert.equal(renderMarkdown("a **b** `c<d`", "id"), "<p>a <strong>b</strong> <code>c&lt;d</code></p>");
});

test("firstHeading", () => {
  assert.equal(firstHeading("intro\n# My Title\n## Sub"), "My Title");
  assert.equal(firstHeading("## only sub"), null);
});

test("without a video id, timestamps stay plain text", () => {
  assert.equal(renderMarkdown("- at [00:01:05] it says"), "<ul><li>at [00:01:05] it says</li></ul>");
});
