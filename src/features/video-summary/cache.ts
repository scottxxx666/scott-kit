export interface CachedSummary {
  markdown: string;
  model: string;
  createdAt: number;
}

/**
 * How many summaries to keep. storage.local is capped at 10 MB for the whole extension
 * (settings and the Logseq queue too), and a summary is roughly 6–10 KB.
 */
export const MAX_SUMMARIES = 200;

/** Adds entry under id, then drops the oldest by createdAt until at most max remain. */
export function withSummary(
  all: Record<string, CachedSummary>,
  id: string,
  entry: CachedSummary,
  max = MAX_SUMMARIES,
): Record<string, CachedSummary> {
  const entries = Object.entries({ ...all, [id]: entry });
  entries.sort(([, a], [, b]) => b.createdAt - a.createdAt);
  return Object.fromEntries(entries.slice(0, max));
}
