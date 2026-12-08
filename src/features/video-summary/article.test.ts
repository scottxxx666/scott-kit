import { test } from "node:test";
import assert from "node:assert/strict";
import { tidyText } from "./article.ts";

test("tidyText collapses spaces, trims lines and keeps at most one blank line", () => {
  assert.equal(tidyText("  Title \n\n\n\n  first  line \t\n second  \n\n"), "Title\n\nfirst line\nsecond");
});

test("tidyText of whitespace only is empty, so the innerText fallback kicks in", () => {
  assert.equal(tidyText(" \n\t\n "), "");
});
