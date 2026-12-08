import { SYSTEM_PROMPT } from "./prompt.ts";

export const GEMINI_ENDPOINT_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  error?: { message?: string };
}

export async function summarizeVideo(
  videoUrl: string,
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!apiKey) throw new Error("尚未設定 Gemini API key");
  const res = await fetchImpl(`${GEMINI_ENDPOINT_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [
        { role: "user", parts: [{ file_data: { file_uri: videoUrl } }, { text: "Summarize this video." }] },
      ],
    }),
  });
  const text = await res.text();
  let json: GeminiResponse = {};
  try {
    json = JSON.parse(text) as GeminiResponse;
  } catch {
    // keep the raw text for the error message
  }
  if (!res.ok) throw new Error(`Gemini API ${res.status}: ${json?.error?.message ?? text}`);
  const candidate = json?.candidates?.[0];
  const out = (candidate?.content?.parts ?? [])
    .filter((p) => p.thought !== true && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!out) {
    throw new Error(`Gemini 沒有回傳內容${candidate?.finishReason ? `（finishReason: ${candidate.finishReason}）` : ""}`);
  }
  return out;
}
