/**
 * Shortens the URL on the clipboard (b23.tv for bilibili.com, PicSee otherwise) and puts the short URL back.
 * Runs entirely in the service worker (no page injection), so it works on any tab.
 */
import { editClipboard } from "../../core/offscreen-clipboard";
import { getSettings } from "../../core/settings";
import { isBilibiliUrl, shortenWithB23 } from "./b23";
import { parseHttpUrl, shortenWithPicsee } from "./picsee";

let busy = false;

export async function shortenClipboardUrl(): Promise<void> {
  // Only one offscreen document may exist, so ignore key presses while one run is in flight.
  if (busy) return;
  busy = true;
  try {
    const { picsee } = await getSettings();
    let short = "";
    let service = "";
    await editClipboard(async (text) => {
      const url = parseHttpUrl(text);
      if (!url) throw new Error("剪貼簿裡不是網址");
      // b23.tv only accepts bilibili.com URLs, and using it saves PicSee's yearly quota.
      if (isBilibiliUrl(url)) {
        service = "b23";
        short = await shortenWithB23(url);
      } else {
        service = "PicSee";
        short = await shortenWithPicsee(url, picsee.token);
      }
      return short;
    });
    notify(`已複製短網址（${service}）`, short);
  } catch (e) {
    notify("縮網址失敗", e instanceof Error ? e.message : String(e));
  } finally {
    busy = false;
  }
}

function notify(title: string, message: string) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("icons/icon-128.png"),
    title,
    message,
  });
}
