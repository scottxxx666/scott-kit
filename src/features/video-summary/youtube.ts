import { youtube, youtubeId } from "../video-timestamp/adapters.ts";

/** The video id of a YouTube watch/shorts/live/embed or youtu.be URL, else null. */
export function youtubeVideoId(href: string | undefined): string | null {
  if (!href) return null;
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return null;
  }
  if (!youtube.match(url)) return null;
  return youtubeId(url) || null;
}
