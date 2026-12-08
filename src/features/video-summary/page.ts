import type { PanelMessage } from "../../core/messages";
import { getSettings } from "../../core/settings";
import { summarizeWithFallback } from "./gemini";
import { firstHeading, renderMarkdown } from "./markdown";
import { youtubeVideoId } from "./youtube";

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
/** The video shown now. Follows the source tab when it moves to another video. */
let videoId = params.get("v");
/** The YouTube tab this side panel belongs to. */
const sourceTabId = Number(params.get("tab")) || undefined;
/** Videos with a Gemini request in flight, so switching away and back doesn't start a second one. */
const pending = new Set<string>();

// Timestamp links navigate the source tab instead of opening a new one.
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

function videoLink(id: string): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  link.target = "_blank";
  link.textContent = "開啟影片";
  return link;
}

function show(id: string, entry: CachedSummary) {
  content.innerHTML = renderMarkdown(entry.markdown, id);
  document.title = firstHeading(entry.markdown) ?? id;
  meta.replaceChildren(`${entry.model} · ${new Date(entry.createdAt).toLocaleString("zh-TW")} · `, videoLink(id));
  status.className = "status";
  status.textContent = "";
  regen.textContent = "重新產生";
}

/** A video without a summary yet: wait for the user instead of spending an API call on every video they pass through. */
function showEmpty(id: string) {
  content.replaceChildren();
  document.title = id;
  meta.replaceChildren(videoLink(id));
  status.className = "status";
  status.textContent = "這支影片還沒有摘要";
  regen.textContent = "摘要這支影片";
}

function showProgress() {
  status.className = "status";
  status.textContent = "Gemini 摘要中…（長影片可能要一分鐘）";
  regen.disabled = true;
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
  if (pending.has(id)) return;
  pending.add(id);
  showProgress();
  try {
    const { gemini } = await getSettings();
    const { markdown, model, failures } = await summarizeWithFallback(
      `https://www.youtube.com/watch?v=${id}`,
      gemini.apiKey,
      [gemini.model, gemini.fallbackModel],
    );
    const entry = { markdown, model, createdAt: Date.now() };
    await saveCache(id, entry);
    if (id === videoId) {
      show(id, entry);
      // Not cached: the note is about this run, not the summary.
      if (failures.length) status.textContent = `主模型失敗，改用 ${model}：${failures.join("；")}`;
    }
  } catch (e) {
    if (id === videoId) showError(e);
  } finally {
    pending.delete(id);
    if (id === videoId) regen.disabled = false;
  }
}

/** Shows the cached summary for id; otherwise generates one if asked to, or waits for the button. */
async function display(id: string, generateIfMissing: boolean) {
  videoId = id;
  history.replaceState(null, "", `?v=${encodeURIComponent(id)}${sourceTabId !== undefined ? `&tab=${sourceTabId}` : ""}`);
  regen.disabled = false;
  const cached = await loadCache(id);
  if (id !== videoId) return;
  if (cached) show(id, cached);
  else showEmpty(id);
  if (pending.has(id)) showProgress();
  else if (!cached && generateIfMissing) void generate(id);
}

regen.addEventListener("click", () => {
  if (videoId) void generate(videoId);
});

// Follow the source tab to another video. Reading the URL needs the youtube.com host permission.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId !== sourceTabId || !info.url) return;
  const id = youtubeVideoId(info.url);
  if (id && id !== videoId) void display(id, false);
});

// The command or icon pressed again while this panel is open closes it (see openVideoSummary).
chrome.runtime.onMessage.addListener((msg: PanelMessage) => {
  if (msg.type === "scottkit:summary-toggle" && msg.tabId === sourceTabId) window.close();
});

if (videoId) {
  void display(videoId, true);
} else {
  showError(new Error("網址缺少影片 ID"));
  regen.disabled = true;
}
