import { test } from "node:test";
import assert from "node:assert/strict";
import { B23_SHARE_URL, isBilibiliUrl, shortenWithB23 } from "./b23.ts";

test("isBilibiliUrl accepts bilibili.com and its subdomains", () => {
  for (const s of ["https://bilibili.com", "https://www.bilibili.com/video/BV1GJ411x7h7", "http://space.bilibili.com/1"]) {
    assert.equal(isBilibiliUrl(s), true, s);
  }
});

test("isBilibiliUrl rejects other hosts, look-alikes, and non-URLs", () => {
  for (const s of ["https://b23.tv/abc", "https://notbilibili.com", "https://bilibili.com.evil.io/x", "https://i0.hdslb.com/a.jpg", "bilibili.com", ""]) {
    assert.equal(isBilibiliUrl(s), false, s);
  }
});

function fakeFetch(status: number, body: string, calls: { url: string; init?: RequestInit }[] = []) {
  return (async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return new Response(body, { status });
  }) as unknown as typeof fetch;
}

test("shortenWithB23 posts the url as oid without cookies and returns data.content", async () => {
  const calls: { url: string; init?: RequestInit }[] = [];
  const res = JSON.stringify({ code: 0, message: "OK", data: { content: "https://b23.tv/995ZqQF", count: 0 } });
  const short = await shortenWithB23("https://www.bilibili.com/video/BV1?p=2&t=3", fakeFetch(200, res, calls));
  assert.equal(short, "https://b23.tv/995ZqQF");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, B23_SHARE_URL);
  assert.equal(calls[0].init?.method, "POST");
  assert.equal(calls[0].init?.credentials, "omit");
  const form = calls[0].init?.body as URLSearchParams;
  assert.equal(form.get("oid"), "https://www.bilibili.com/video/BV1?p=2&t=3");
  assert.equal(form.get("share_channel"), "COPY");
});

test("shortenWithB23 treats code 0 without content as a non-whitelisted URL", async () => {
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", fakeFetch(200, '{"code":0,"data":{"count":0}}')), /白名單/);
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", fakeFetch(200, '{"code":0}')), /白名單/);
});

test("shortenWithB23 reports API error codes, HTTP errors, and bad JSON", async () => {
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", fakeFetch(200, '{"code":-400,"message":"请求错误"}')), /B 站 API 錯誤 -400: 请求错误/);
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", fakeFetch(200, "null")), /B 站 API 錯誤/);
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", fakeFetch(412, "blocked")), /B 站 API 412: blocked/);
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", fakeFetch(200, "<html>")), /不是 JSON/);
});

test("shortenWithB23 maps a network failure to a readable error", async () => {
  const failing = (async () => {
    throw new TypeError("Failed to fetch");
  }) as unknown as typeof fetch;
  await assert.rejects(shortenWithB23("https://www.bilibili.com/x", failing), /連不到 B 站/);
});
