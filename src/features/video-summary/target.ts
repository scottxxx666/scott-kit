import { youtubeVideoId } from "./youtube.ts";

/** What a summary panel shows: a YouTube video, or any other http(s) page read as an article. */
export type SummaryTarget = { kind: "video"; id: string } | { kind: "article"; url: string };

/** The target for a tab URL, or null for pages that can't be summarized (chrome://, file:, ...). */
export function summaryTarget(href: string | undefined): SummaryTarget | null {
  const id = youtubeVideoId(href);
  if (id) return { kind: "video", id };
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  url.hash = "";
  return { kind: "article", url: url.href };
}

/** The cache key: the video id, or the article URL without its #fragment. */
export function targetKey(t: SummaryTarget): string {
  return t.kind === "video" ? t.id : t.url;
}

/** The side panel page's query string: ?v=<id> or ?u=<url>, plus &tab=<source tab>. */
export function panelQuery(t: SummaryTarget, tabId: number | undefined): string {
  const q = new URLSearchParams(t.kind === "video" ? { v: t.id } : { u: t.url });
  if (tabId !== undefined) q.set("tab", String(tabId));
  return `?${q}`;
}

export function parsePanelQuery(search: string): { target: SummaryTarget | null; tabId: number | undefined } {
  const q = new URLSearchParams(search);
  const v = q.get("v");
  const u = q.get("u");
  const target: SummaryTarget | null = v ? { kind: "video", id: v } : u ? { kind: "article", url: u } : null;
  return { target, tabId: Number(q.get("tab")) || undefined };
}
