import { test } from "node:test";
import assert from "node:assert/strict";
import { type CachedSummary, withSummary } from "./cache.ts";

const at = (createdAt: number): CachedSummary => ({ markdown: `m${createdAt}`, model: "x", createdAt });

test("keeps everything while under the limit", () => {
  const out = withSummary({ a: at(1) }, "b", at(2), 3);
  assert.deepEqual(Object.keys(out).sort(), ["a", "b"]);
});

test("drops the oldest entries past the limit, whatever the insertion order", () => {
  const all = { c: at(3), a: at(1), b: at(2) };
  const out = withSummary(all, "d", at(4), 2);
  assert.deepEqual(Object.keys(out).sort(), ["c", "d"]);
});

test("regenerating an existing video replaces it instead of adding a second entry", () => {
  const out = withSummary({ a: at(1), b: at(2) }, "a", at(3), 2);
  assert.deepEqual(Object.keys(out).sort(), ["a", "b"]);
  assert.equal(out.a.createdAt, 3);
});

test("a regenerated old video counts as new and survives pruning", () => {
  const out = withSummary({ a: at(1), b: at(2), c: at(3) }, "a", at(4), 2);
  assert.deepEqual(Object.keys(out).sort(), ["a", "c"]);
});

test("does not mutate the stored object", () => {
  const all = { a: at(1), b: at(2) };
  withSummary(all, "c", at(3), 2);
  assert.deepEqual(Object.keys(all), ["a", "b"]);
});
