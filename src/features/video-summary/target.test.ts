import { test } from "node:test";
import assert from "node:assert/strict";
import { panelQuery, parsePanelQuery, summaryTarget, targetKey } from "./target.ts";

test("summaryTarget: YouTube videos are videos", () => {
  assert.deepEqual(summaryTarget("https://www.youtube.com/watch?v=abc123&t=5"), { kind: "video", id: "abc123" });
  assert.deepEqual(summaryTarget("https://youtu.be/abc123"), { kind: "video", id: "abc123" });
});

test("summaryTarget: other http(s) pages are articles, without the #fragment", () => {
  assert.deepEqual(summaryTarget("https://a.example/post?x=1#comments"), { kind: "article", url: "https://a.example/post?x=1" });
  assert.deepEqual(summaryTarget("http://a.example/"), { kind: "article", url: "http://a.example/" });
});

test("summaryTarget: YouTube pages that are not videos count as articles", () => {
  assert.deepEqual(summaryTarget("https://www.youtube.com/"), { kind: "article", url: "https://www.youtube.com/" });
});

test("summaryTarget: unsupported or missing URLs give null", () => {
  for (const href of [undefined, "", "not a url", "chrome://extensions", "file:///x.html", "chrome-extension://id/options.html"]) {
    assert.equal(summaryTarget(href), null, String(href));
  }
});

test("targetKey is the video id or the article URL", () => {
  assert.equal(targetKey({ kind: "video", id: "abc" }), "abc");
  assert.equal(targetKey({ kind: "article", url: "https://a.example/p" }), "https://a.example/p");
});

test("panelQuery and parsePanelQuery round-trip, including URLs with & and #", () => {
  const article = { kind: "article", url: "https://a.example/p?x=1&y=2" } as const;
  assert.deepEqual(parsePanelQuery(panelQuery(article, 7)), { target: article, tabId: 7 });
  const video = { kind: "video", id: "abc" } as const;
  assert.equal(panelQuery(video, 7), "?v=abc&tab=7");
  assert.deepEqual(parsePanelQuery(panelQuery(video, undefined)), { target: video, tabId: undefined });
});

test("parsePanelQuery with neither v nor u gives no target", () => {
  assert.deepEqual(parsePanelQuery("?tab=3"), { target: null, tabId: 3 });
});
