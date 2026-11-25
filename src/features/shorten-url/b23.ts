/**
 * Bilibili's own share endpoint, which turns a bilibili.com URL into a b23.tv short link.
 * Unofficial (it's what the app's "copy link" button calls), needs no login or token,
 * and only accepts bilibili.com URLs. It answers 412 to a chrome-extension:// Origin, which
 * public/rules/b23-origin.json strips. Kept free of chrome.* so it can be unit-tested with node:test.
 */
export const B23_SHARE_URL = "https://api.bilibili.com/x/share/click";

export function isBilibiliUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return host === "bilibili.com" || host.endsWith(".bilibili.com");
  } catch {
    return false;
  }
}

export async function shortenWithB23(url: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const form = new URLSearchParams({
    build: "6700300",
    buvid: "0",
    oid: url,
    platform: "android",
    share_channel: "COPY",
    share_id: "public.webview.0.0.pv",
    share_mode: "3",
  });
  let res: Response;
  try {
    // credentials: "omit" so the link isn't tied to the bilibili account logged in to this browser.
    res = await fetchImpl(B23_SHARE_URL, { method: "POST", body: form, credentials: "omit" });
  } catch {
    throw new Error("連不到 B 站（網路問題？）");
  }
  const text = await res.text();
  if (!res.ok) throw new Error(`B 站 API ${res.status}: ${text.slice(0, 200)}`);
  let body: { code?: unknown; message?: unknown; data?: { content?: unknown } } | null;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Error(`B 站回應不是 JSON: ${text.slice(0, 200)}`);
  }
  if (body?.code !== 0) throw new Error(`B 站 API 錯誤 ${String(body?.code)}: ${String(body?.message ?? "")}`);
  // A URL outside bilibili's whitelist still returns code 0, just without `content`.
  const short = body.data?.content;
  if (typeof short !== "string" || !short) throw new Error("B 站沒有回傳短網址（網址不在 B 站白名單內？）");
  return short;
}
