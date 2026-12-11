import assert from "node:assert/strict";
import { test } from "node:test";
import { isCategoryHidden, visibleCategories } from "../src/lib/categories.ts";

test("空分類隱藏，有內容後自動出現", () => {
  assert.deepEqual(visibleCategories([{ category: "money" }]).map((c) => c.slug), ["money"]);
  assert.ok(isCategoryHidden("/category/main-missions/", ["money"]));
  assert.ok(!isCategoryHidden("/category/main-missions/", ["main-missions"]));
  assert.ok(!isCategoryHidden("/map/", []));
});
