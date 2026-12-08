// Injected by the summary side panel (page.ts) into the article tab. It only defines a function;
// the panel calls it in a second executeScript, since a bundled IIFE file can't return a value.
import { extractArticle } from "./article";

(window as unknown as { __scottkitExtractArticle: typeof extractArticle }).__scottkitExtractArticle = extractArticle;
