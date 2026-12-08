const TIMESTAMP = /\[(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\]/g;

/** "01:05:10" or "05:10" to seconds. */
export function parseTimestamp(s: string): number | null {
  const m = s.match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return null;
  return Number(m[1] ?? 0) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** Without a videoId (article summaries) timestamps stay plain text. */
function inline(text: string, videoId: string | undefined): string {
  const html = escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  if (!videoId) return html;
  return html.replace(TIMESTAMP, (m, h: string | undefined, mm: string, ss: string) => {
    const seconds = parseTimestamp(`${h ? `${h}:` : ""}${mm}:${ss}`);
    return `<a href="https://youtu.be/${encodeURIComponent(videoId)}?t=${seconds}" target="_blank">${m}</a>`;
  });
}

export function firstHeading(md: string): string | null {
  const m = md.match(/^# +(.+?)\s*$/m);
  return m ? m[1] : null;
}

export function renderMarkdown(md: string, videoId?: string): string {
  const out: string[] = [];
  let para: string[] = [];
  let list: string[] = [];
  const flush = () => {
    if (para.length) out.push(`<p>${inline(para.join(" "), videoId)}</p>`);
    if (list.length) out.push(`<ul>${list.map((li) => `<li>${inline(li, videoId)}</li>`).join("")}</ul>`);
    para = [];
    list = [];
  };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    const heading = line.match(/^(#{1,3}) +(.+)$/);
    const bullet = line.match(/^[-*] +(.+)$/);
    if (!line) flush();
    else if (heading) {
      flush();
      out.push(`<h${heading[1].length}>${inline(heading[2], videoId)}</h${heading[1].length}>`);
    } else if (bullet) {
      if (para.length) flush();
      list.push(bullet[1]);
    } else {
      if (list.length) flush();
      para.push(line);
    }
  }
  flush();
  return out.join("\n");
}
