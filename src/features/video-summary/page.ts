import { getSettings } from "../../core/settings";
import { summarizeVideo } from "./gemini";
import { firstHeading, renderMarkdown } from "./markdown";

const CACHE_KEY = "videoSummaries";
interface CachedSummary {
  markdown: string;
  model: string;
  createdAt: number;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const content = $("content");
const status = $("status");
const meta = $("meta");
const regen = $<HTMLButtonElement>("regen");

const params = new URLSearchParams(location.search);
const videoId = params.get("v");
/** The YouTube tab this side panel belongs to: timestamp links navigate it instead of opening a new tab. */
const sourceTabId = Number(params.get("tab")) || undefined;

content.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a");
  if (!a || sourceTabId === undefined) return;
  e.preventDefault();
  void chrome.tabs.update(sourceTabId, { url: a.href });
});

async function loadCache(id: string): Promise<CachedSummary | undefined> {
  const all = (await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY] as Record<string, CachedSummary> | undefined;
  return all?.[id];
}

async function saveCache(id: string, entry: CachedSummary): Promise<void> {
  const all = ((await chrome.storage.local.get(CACHE_KEY))[CACHE_KEY] ?? {}) as Record<string, CachedSummary>;
  all[id] = entry;
  await chrome.storage.local.set({ [CACHE_KEY]: all });
}

function show(id: string, entry: CachedSummary) {
  content.innerHTML = renderMarkdown(entry.markdown, id);
  document.title = firstHeading(entry.markdown) ?? id;
  meta.textContent = "";
  const link = document.createElement("a");
  link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  link.target = "_blank";
  link.textContent = "開啟影片";
  meta.append(`${entry.model} · ${new Date(entry.createdAt).toLocaleString("zh-TW")} · `, link);
}

function showError(e: unknown) {
  const message = e instanceof Error ? e.message : String(e);
  status.className = "status err";
  status.textContent = message;
  if (message === "尚未設定 Gemini API key") {
    const btn = document.createElement("button");
    btn.textContent = "開啟設定";
    btn.addEventListener("click", () => chrome.runtime.openOptionsPage());
    status.append(" ", btn);
  }
}

async function generate(id: string) {
  regen.disabled = true;
  status.className = "status";
  status.textContent = "Gemini 摘要中…（長影片可能要一分鐘）";
  try {
    const { gemini } = await getSettings();
    const markdown = await summarizeVideo(`https://www.youtube.com/watch?v=${id}`, gemini.apiKey, gemini.model);
    const entry = { markdown, model: gemini.model, createdAt: Date.now() };
    await saveCache(id, entry);
    show(id, entry);
    status.textContent = "";
  } catch (e) {
    showError(e);
  } finally {
    regen.disabled = false;
  }
}

async function main() {
  if (!videoId) {
    showError(new Error("網址缺少影片 ID"));
    regen.disabled = true;
    return;
  }
  const id = videoId;
  document.title = id;
  regen.addEventListener("click", () => void generate(id));
  const cached = await loadCache(id);
  if (cached) {
    show(id, cached);
    status.textContent = "";
  } else {
    await generate(id);
  }
}

void main();
