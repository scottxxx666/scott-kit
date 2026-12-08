import type { PanelMessage } from "../../core/messages";
import { youtubeVideoId } from "./youtube";

/**
 * Toggles the summary page for the tab's video in that tab's side panel. Returns false if the
 * tab is not a YouTube video. sidePanel.open() only works inside the user gesture (icon click
 * or command), so nothing may be awaited before it.
 *
 * The worker keeps no open/closed state (it would be lost when the worker sleeps). Instead it
 * always calls open(), a no-op on an open panel, and broadcasts a toggle message: a panel that
 * was already open closes itself, and one that open() just created has no listener yet so it
 * stays open. The message goes out first, before setOptions can reload an open panel at a new path.
 */
export async function openVideoSummary(tab?: chrome.tabs.Tab): Promise<boolean> {
  const id = youtubeVideoId(tab?.url);
  if (tab?.id === undefined || !id) return false;
  const msg: PanelMessage = { type: "scottkit:summary-toggle", tabId: tab.id };
  // Rejects with "Receiving end does not exist" when no panel is open.
  chrome.runtime.sendMessage(msg).catch(() => {});
  const path = `summary.html?v=${encodeURIComponent(id)}&tab=${tab.id}`;
  void chrome.sidePanel.setOptions({ tabId: tab.id, path, enabled: true });
  await chrome.sidePanel.open({ tabId: tab.id });
  return true;
}
