import { Readability } from "@mozilla/readability";

export interface ExtractedArticle {
  title: string;
  text: string;
}

/** Collapses runs of spaces and blank lines left over from the page's layout. */
export function tidyText(s: string): string {
  return s
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * Reads the article on the current page. Readability works on a clone because it rewrites the
 * DOM it is given. Only plain text leaves the page: Readability's HTML output is not sanitized.
 */
export function extractArticle(): ExtractedArticle {
  const parsed = new Readability(document.cloneNode(true) as Document).parse();
  const text = tidyText(parsed?.textContent ?? "") || tidyText(document.body?.innerText ?? "");
  return { title: parsed?.title?.trim() || document.title, text };
}
