import { ARTICLE_PROMPT, SYSTEM_PROMPT } from "./prompt.ts";

export const GEMINI_ENDPOINT_BASE = "https://generativelanguage.googleapis.com/v1beta/models";

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  error?: { message?: string };
}

/** A failed Gemini call. `status` is the HTTP status; undefined when the call succeeded but returned no text. */
export class GeminiError extends Error {
  readonly status?: number;
  constructor(message: string, status?: number) {
    super(message);
    this.status = status;
  }
}

/**
 * Whether another model might succeed where this one failed: quota (429), server trouble (5xx),
 * an unknown model name (404) or empty output. Bad keys and bad requests fail on every model.
 */
export function isModelFailure(e: unknown): boolean {
  if (!(e instanceof GeminiError)) return false;
  return e.status === undefined || e.status === 404 || e.status === 429 || e.status >= 500;
}

/** What to summarize: a video Gemini watches by URL, or article text read from the page. */
export type SummaryInput = { kind: "video"; url: string } | { kind: "article"; url: string; title: string; text: string };

export function requestBody(input: SummaryInput) {
  if (input.kind === "video") {
    return {
      system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
      contents: [{ role: "user", parts: [{ file_data: { file_uri: input.url } }, { text: "Summarize this video." }] }],
    };
  }
  return {
    system_instruction: { parts: [{ text: ARTICLE_PROMPT }] },
    contents: [
      {
        role: "user",
        parts: [{ text: `Title: ${input.title}\nURL: ${input.url}\n\n${input.text}` }, { text: "Summarize this article." }],
      },
    ],
  };
}

export interface SummaryResult {
  markdown: string;
  /** The model that produced it. */
  model: string;
  /** Why earlier models were skipped, in order: "model: message". */
  failures: string[];
}

/** Tries each model in order, moving on only after a model failure (see isModelFailure). */
export async function summarizeWithFallback(
  input: SummaryInput,
  apiKey: string,
  models: string[],
  fetchImpl: typeof fetch = fetch,
): Promise<SummaryResult> {
  const failures: string[] = [];
  const list = models.filter(Boolean);
  for (const [i, model] of list.entries()) {
    try {
      return { markdown: await summarize(input, apiKey, model, fetchImpl), model, failures };
    } catch (e) {
      if (i === list.length - 1 || !isModelFailure(e)) {
        if (failures.length && e instanceof Error) e.message = `${e.message}（先前：${failures.join("；")}）`;
        throw e;
      }
      failures.push(`${model}: ${(e as Error).message}`);
    }
  }
  throw new Error("沒有設定 Gemini 模型");
}

export async function summarize(
  input: SummaryInput,
  apiKey: string,
  model: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  if (!apiKey) throw new Error("尚未設定 Gemini API key");
  const res = await fetchImpl(`${GEMINI_ENDPOINT_BASE}/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
    body: JSON.stringify(requestBody(input)),
  });
  const text = await res.text();
  let json: GeminiResponse = {};
  try {
    json = JSON.parse(text) as GeminiResponse;
  } catch {
    // keep the raw text for the error message
  }
  if (!res.ok) throw new GeminiError(`Gemini API ${res.status}: ${json?.error?.message ?? text}`, res.status);
  const candidate = json?.candidates?.[0];
  const out = (candidate?.content?.parts ?? [])
    .filter((p) => p.thought !== true && typeof p.text === "string")
    .map((p) => p.text)
    .join("")
    .trim();
  if (!out) {
    throw new GeminiError(`Gemini 沒有回傳內容${candidate?.finishReason ? `（finishReason: ${candidate.finishReason}）` : ""}`);
  }
  return out;
}
