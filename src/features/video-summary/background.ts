import { youtubeVideoId } from "./youtube";

/**
 * Shows the summary page for the tab's video in that tab's side panel. Returns false if the
 * tab is not a YouTube video. sidePanel.open() only works inside the user gesture (icon click
 * or command), so nothing may be awaited before it.
 */
export async function openVideoSummary(tab?: chrome.tabs.Tab): Promise<boolean> {
  const id = youtubeVideoId(tab?.url);
  if (tab?.id === undefined || !id) return false;
  const path = `summary.html?v=${encodeURIComponent(id)}&tab=${tab.id}`;
  void chrome.sidePanel.setOptions({ tabId: tab.id, path, enabled: true });
  await chrome.sidePanel.open({ tabId: tab.id });
  return true;
}
