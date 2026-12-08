import { test } from "node:test";
import assert from "node:assert/strict";
import { youtubeVideoId } from "./youtube.ts";

test("extracts ids from YouTube URL forms", () => {
  assert.equal(youtubeVideoId("https://www.youtube.com/watch?v=abc123&t=5"), "abc123");
  assert.equal(youtubeVideoId("https://youtu.be/abc123?t=5"), "abc123");
  assert.equal(youtubeVideoId("https://www.youtube.com/shorts/abc_123"), "abc_123");
  assert.equal(youtubeVideoId("https://m.youtube.com/live/abc123"), "abc123");
  assert.equal(youtubeVideoId("https://www.youtube.com/embed/abc123"), "abc123");
});

test("returns null for non-video, non-YouTube and garbage", () => {
  assert.equal(youtubeVideoId("https://www.youtube.com/"), null);
  assert.equal(youtubeVideoId("https://example.com/watch?v=abc"), null);
  assert.equal(youtubeVideoId("not a url"), null);
  assert.equal(youtubeVideoId(undefined), null);
});
