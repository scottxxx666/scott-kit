import { test } from "node:test";
import assert from "node:assert/strict";
import { GEMINI_ENDPOINT_BASE, GeminiError, isModelFailure, summarize, summarizeWithFallback, type SummaryInput } from "./gemini.ts";
import { ARTICLE_PROMPT, SYSTEM_PROMPT } from "./prompt.ts";

const video = (url: string): SummaryInput => ({ kind: "video", url });

function fakeFetch(status: number, body: unknown, calls: { url: string; init?: RequestInit }[] = []) {
  return (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

const ok = (parts: unknown[], finishReason?: string) => ({ candidates: [{ content: { parts }, finishReason }] });

test("sends the video URL as file_data with key header and system prompt", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const md = await summarize(video("https://www.youtube.com/watch?v=abc"), "KEY", "gemini-x/y", fakeFetch(200, ok([{ text: "# Hi" }]), calls));
  assert.equal(md, "# Hi");
  assert.equal(calls[0].url, `${GEMINI_ENDPOINT_BASE}/gemini-x%2Fy:generateContent`);
  assert.equal(calls[0].init?.method, "POST");
  const headers = calls[0].init?.headers as Record<string, string>;
  assert.equal(headers["x-goog-api-key"], "KEY");
  assert.equal(headers["Content-Type"], "application/json");
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
    system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
    contents: [
      { role: "user", parts: [{ file_data: { file_uri: "https://www.youtube.com/watch?v=abc" } }, { text: "Summarize this video." }] },
    ],
  });
});

test("sends article text as plain text with the article prompt", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const input: SummaryInput = { kind: "article", url: "https://a.example/p", title: "T", text: "Body" };
  await summarize(input, "KEY", "m", fakeFetch(200, ok([{ text: "# T" }]), calls));
  assert.deepEqual(JSON.parse(String(calls[0].init?.body)), {
    system_instruction: { parts: [{ text: ARTICLE_PROMPT }] },
    contents: [
      { role: "user", parts: [{ text: "Title: T\nURL: https://a.example/p\n\nBody" }, { text: "Summarize this article." }] },
    ],
  });
});

test("missing API key throws without calling fetch", async () => {
  const calls: { url: string }[] = [];
  await assert.rejects(summarize(video("u"), "", "m", fakeFetch(200, {}, calls)), /尚未設定 Gemini API key/);
  assert.equal(calls.length, 0);
});

test("surfaces the API error message, or raw text if not JSON", async () => {
  await assert.rejects(summarize(video("u"), "k", "m", fakeFetch(400, { error: { message: "bad key" } })), /Gemini API 400: bad key/);
  await assert.rejects(summarize(video("u"), "k", "m", fakeFetch(502, "upstream down")), /Gemini API 502: upstream down/);
});

test("skips thought parts and joins the rest", async () => {
  const md = await summarize(video("u"), "k", "m", fakeFetch(200, ok([{ text: "thinking", thought: true }, { text: "A" }, { text: "B" }])));
  assert.equal(md, "AB");
});

test("empty output throws, including finishReason", async () => {
  await assert.rejects(summarize(video("u"), "k", "m", fakeFetch(200, ok([], "SAFETY"))), /SAFETY/);
  await assert.rejects(summarize(video("u"), "k", "m", fakeFetch(200, {})), /沒有回傳內容/);
});

/** Answers each call with the next [status, body] in order. */
function scriptedFetch(responses: [number, unknown][], calls: string[] = []) {
  return (async (url: string) => {
    calls.push(url);
    const [status, body] = responses[calls.length - 1];
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

test("isModelFailure: quota, 5xx, unknown model and empty output are model failures", () => {
  for (const s of [404, 429, 500, 503]) assert.equal(isModelFailure(new GeminiError("x", s)), true, String(s));
  assert.equal(isModelFailure(new GeminiError("empty")), true);
});

test("isModelFailure: bad request/key and non-Gemini errors are not", () => {
  for (const s of [400, 401, 403]) assert.equal(isModelFailure(new GeminiError("x", s)), false, String(s));
  assert.equal(isModelFailure(new Error("尚未設定 Gemini API key")), false);
});

test("summarizeWithFallback uses the first model when it works", async () => {
  const calls: string[] = [];
  const r = await summarizeWithFallback(video("u"), "k", ["a", "b"], scriptedFetch([[200, ok([{ text: "A" }])]], calls));
  assert.deepEqual(r, { markdown: "A", model: "a", failures: [] });
  assert.equal(calls.length, 1);
});

test("summarizeWithFallback moves to the next model after a quota error", async () => {
  const calls: string[] = [];
  const f = scriptedFetch([[429, { error: { message: "quota" } }], [200, ok([{ text: "B" }])]], calls);
  const r = await summarizeWithFallback(video("u"), "k", ["a", "b"], f);
  assert.equal(r.markdown, "B");
  assert.equal(r.model, "b");
  assert.deepEqual(r.failures, ["a: Gemini API 429: quota"]);
  assert.match(calls[1], /\/b:generateContent$/);
});

test("summarizeWithFallback does not retry a bad key on another model", async () => {
  const calls: string[] = [];
  const f = scriptedFetch([[400, { error: { message: "API key not valid" } }]], calls);
  await assert.rejects(summarizeWithFallback(video("u"), "k", ["a", "b"], f), { message: "Gemini API 400: API key not valid" });
  assert.equal(calls.length, 1);
});

test("summarizeWithFallback reports every model's failure when all fail", async () => {
  const f = scriptedFetch([[503, "overloaded"], [429, "quota"]]);
  await assert.rejects(summarizeWithFallback(video("u"), "k", ["a", "b"], f), (e: Error) => {
    assert.equal(e.message, "Gemini API 429: quota（先前：a: Gemini API 503: overloaded）");
    return true;
  });
});

test("summarizeWithFallback skips an empty fallback model", async () => {
  const calls: string[] = [];
  await assert.rejects(summarizeWithFallback(video("u"), "k", ["a", ""], scriptedFetch([[503, "down"]], calls)), { message: "Gemini API 503: down" });
  assert.equal(calls.length, 1);
});

test("summarizeWithFallback with a missing key calls nothing", async () => {
  const calls: string[] = [];
  await assert.rejects(summarizeWithFallback(video("u"), "", ["a", "b"], scriptedFetch([], calls)), /尚未設定 Gemini API key/);
  assert.equal(calls.length, 0);
});
