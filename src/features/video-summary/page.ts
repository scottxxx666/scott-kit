import type { PanelMessage } from "../../core/messages";
import { getSettings } from "../../core/settings";
import type { ExtractedArticle } from "./article";
import { type CachedSummary, withSummary } from "./cache";
import { type SummaryInput, summarizeWithFallback } from "./gemini";
import { firstHeading, renderMarkdown } from "./markdown";
import { panelQuery, parsePanelQuery, type SummaryTarget, summaryTarget, targetKey } from "./target";

const CACHE_KEYS = { video: "videoSummaries", article: "articleSummaries" } as const;

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const content = $("content");
const status = $("status");
const meta = $("meta");
const regen = $<HTMLButtonElement>("regen");

const params = parsePanelQuery(location.search);
/** What is shown now. Follows the source tab when it moves to another video or page. */
let current = params.target;
/** The tab this side panel belongs to. */
const sourceTabId = params.tabId;
/** Targets with a Gemini request in flight (by targetKey), so switching away and back doesn't start a second one. */
const pending = new Set<string>();

const isCurrent = (t: SummaryTarget) => current !== null && targetKey(current) === targetKey(t);

// Timestamp links navigate the source tab instead of opening a new one.
content.addEventListener("click", (e) => {
  const a = (e.target as HTMLElement).closest("a");
  if (!a || sourceTabId === undefined || current?.kind !== "video") return;
  e.preventDefault();
  void chrome.tabs.update(sourceTabId, { url: a.href });
});

async function loadCache(t: SummaryTarget): Promise<CachedSummary | undefined> {
  const key = CACHE_KEYS[t.kind];
  const all = (await chrome.storage.local.get(key))[key] as Record<string, CachedSummary> | undefined;
  return all?.[targetKey(t)];
}

async function saveCache(t: SummaryTarget, entry: CachedSummary): Promise<void> {
  const key = CACHE_KEYS[t.kind];
  const all = ((await chrome.storage.local.get(key))[key] ?? {}) as Record<string, CachedSummary>;
  await chrome.storage.local.set({ [key]: withSummary(all, targetKey(t), entry) });
}

function sourceLink(t: SummaryTarget): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = t.kind === "video" ? `https://www.youtube.com/watch?v=${encodeURIComponent(t.id)}` : t.url;
  link.target = "_blank";
  link.textContent = t.kind === "video" ? "開啟影片" : "開啟文章";
  return link;
}

function show(t: SummaryTarget, entry: CachedSummary) {
  content.innerHTML = renderMarkdown(entry.markdown, t.kind === "video" ? t.id : undefined);
  document.title = firstHeading(entry.markdown) ?? targetKey(t);
  meta.replaceChildren(`${entry.model} · ${new Date(entry.createdAt).toLocaleString("zh-TW")} · `, sourceLink(t));
  status.className = "status";
  status.textContent = "";
  regen.textContent = "重新產生";
}

/** No summary yet: wait for the user instead of spending an API call on every video or page they pass through. */
function showEmpty(t: SummaryTarget) {
  content.replaceChildren();
  document.title = targetKey(t);
  meta.replaceChildren(sourceLink(t));
  status.className = "status";
  status.textContent = t.kind === "video" ? "這支影片還沒有摘要" : "這篇文章還沒有摘要";
  regen.textContent = t.kind === "video" ? "摘要這支影片" : "摘要這篇文章";
}

function showProgress(t: SummaryTarget) {
  status.className = "status";
  status.textContent = t.kind === "video" ? "Gemini 摘要中…（長影片可能要一分鐘）" : "Gemini 摘要中…";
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

/**
 * Reads the article text from the source tab. This uses the activeTab grant from the icon click
 * or command, which lasts until the tab leaves the site, so first check the tab still shows this page.
 */
async function readArticle(url: string): Promise<SummaryInput> {
  const again = "請在文章頁再按一次圖示";
  if (sourceTabId === undefined) throw new Error(`找不到文章分頁，${again}`);
  const tab = await chrome.tabs.get(sourceTabId).catch(() => undefined);
  const now = summaryTarget(tab?.url);
  if (now?.kind !== "article" || now.url !== url) throw new Error(`分頁已經不在這篇文章，${again}`);
  let article: ExtractedArticle | undefined;
  try {
    const target = { tabId: sourceTabId };
    await chrome.scripting.executeScript({ target, files: ["features/article-extract.js"] });
    const [r] = await chrome.scripting.executeScript({
      target,
      func: () =>
        (window as unknown as { __scottkitExtractArticle: () => ExtractedArticle }).__scottkitExtractArticle(),
    });
    article = r?.result as ExtractedArticle | undefined;
  } catch (e) {
    throw new Error(`無法讀取這個頁面（${e instanceof Error ? e.message : String(e)}），${again}`);
  }
  if (!article?.text) throw new Error("這個頁面沒有可摘要的文字");
  return { kind: "article", url, title: article.title, text: article.text };
}

async function generate(t: SummaryTarget) {
  const key = targetKey(t);
  if (pending.has(key)) return;
  pending.add(key);
  showProgress(t);
  try {
    const input: SummaryInput =
      t.kind === "video" ? { kind: "video", url: `https://www.youtube.com/watch?v=${t.id}` } : await readArticle(t.url);
    const { gemini } = await getSettings();
    const { markdown, model, failures } = await summarizeWithFallback(input, gemini.apiKey, [
      gemini.model,
      gemini.fallbackModel,
    ]);
    const entry = { markdown, model, createdAt: Date.now() };
    await saveCache(t, entry);
    if (isCurrent(t)) {
      show(t, entry);
      // Not cached: the note is about this run, not the summary.
      if (failures.length) status.textContent = `主模型失敗，改用 ${model}：${failures.join("；")}`;
    }
  } catch (e) {
    if (isCurrent(t)) showError(e);
  } finally {
    pending.delete(key);
    if (isCurrent(t)) regen.disabled = false;
  }
}

/** Shows the cached summary for t; otherwise generates one if asked to, or waits for the button. */
async function display(t: SummaryTarget, generateIfMissing: boolean) {
  current = t;
  history.replaceState(null, "", panelQuery(t, sourceTabId));
  regen.disabled = false;
  const cached = await loadCache(t);
  if (!isCurrent(t)) return;
  if (cached) show(t, cached);
  else showEmpty(t);
  if (pending.has(targetKey(t))) showProgress(t);
  else if (!cached && generateIfMissing) void generate(t);
}

regen.addEventListener("click", () => {
  if (current) void generate(current);
});

// Follow the source tab. info.url is only visible with host access: youtube.com (host permission)
// for videos, and the activeTab grant for pages on the article's own site. A video panel ignores
// non-video pages, so YouTube's home page or search doesn't replace it.
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (tabId !== sourceTabId || !info.url) return;
  const t = summaryTarget(info.url);
  if (!t || isCurrent(t)) return;
  if (t.kind === "article" && current?.kind !== "article") return;
  void display(t, false);
});

// The command or icon pressed again while this panel is open closes it (see openSummary).
chrome.runtime.onMessage.addListener((msg: PanelMessage) => {
  if (msg.type === "scottkit:summary-toggle" && msg.tabId === sourceTabId) window.close();
});

if (current) {
  void display(current, true);
} else {
  showError(new Error("網址缺少影片 ID 或文章網址"));
  regen.disabled = true;
}
