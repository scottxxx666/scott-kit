import { test } from "node:test";
import assert from "node:assert/strict";
import { GEMINI_ENDPOINT_BASE, summarizeVideo } from "./gemini.ts";
import { SYSTEM_PROMPT } from "./prompt.ts";

function fakeFetch(status: number, body: unknown, calls: { url: string; init?: RequestInit }[] = []) {
  return (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
}

const ok = (parts: unknown[], finishReason?: string) => ({ candidates: [{ content: { parts }, finishReason }] });

test("sends the video URL as file_data with key header and system prompt", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const md = await summarizeVideo("https://www.youtube.com/watch?v=abc", "KEY", "gemini-x/y", fakeFetch(200, ok([{ text: "# Hi" }]), calls));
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

test("missing API key throws without calling fetch", async () => {
  const calls: { url: string }[] = [];
  await assert.rejects(summarizeVideo("u", "", "m", fakeFetch(200, {}, calls)), /尚未設定 Gemini API key/);
  assert.equal(calls.length, 0);
});

test("surfaces the API error message, or raw text if not JSON", async () => {
  await assert.rejects(summarizeVideo("u", "k", "m", fakeFetch(400, { error: { message: "bad key" } })), /Gemini API 400: bad key/);
  await assert.rejects(summarizeVideo("u", "k", "m", fakeFetch(502, "upstream down")), /Gemini API 502: upstream down/);
});

test("skips thought parts and joins the rest", async () => {
  const md = await summarizeVideo("u", "k", "m", fakeFetch(200, ok([{ text: "thinking", thought: true }, { text: "A" }, { text: "B" }])));
  assert.equal(md, "AB");
});

test("empty output throws, including finishReason", async () => {
  await assert.rejects(summarizeVideo("u", "k", "m", fakeFetch(200, ok([], "SAFETY"))), /SAFETY/);
  await assert.rejects(summarizeVideo("u", "k", "m", fakeFetch(200, {})), /沒有回傳內容/);
});
