import assert from "node:assert/strict";
import { test } from "node:test";
import { isCategoryHidden, visibleCategories } from "../src/lib/categories.ts";

test("空分類隱藏，有內容後自動出現", () => {
  assert.deepEqual(visibleCategories([{ category: "money" }]).map((c) => c.slug), ["money"]);
  assert.ok(isCategoryHidden("/category/main-missions/", ["money"]));
  assert.ok(!isCategoryHidden("/category/main-missions/", ["main-missions"]));
  assert.ok(!isCategoryHidden("/map/", []));
});

import { groups, mergeReferences, reading, topic } from "../src/lib/library.ts";
import { CATEGORIES } from "../src/lib/types.ts";

test("每個分類只有一個導覽位置，任務章節和地點子類不混用",()=>{
  assert.deepEqual(groups.flatMap(g=>g[2].split(" ")).sort(),CATEGORIES.map(c=>c.slug).sort());
  assert.equal(topic({category:"main-missions",titleZh:"任務",tags:[]},"第二章"),"第二章");
  assert.equal(topic({category:"locations",titleZh:"Vice City",tags:[]},"第二章"),"區域與城市");
  assert.equal(topic({category:"weapons",titleZh:"消音器",tags:[]}),"改裝與配件");
});

test("參考索引依網址、標題、實體、任務或摘要合併，保留 Oplay 優先順序",()=>{
  const first={...reading[0],entity:"Vice City",mission:"甲任務"};
  const other={...first,href:"https://example.com/a",title:"另一標題",entity:"乙",mission:"丙",summary:"獨立內容"};
  for(const change of [{href:first.href+"?utm_source=test"},{title:"GTA 6 "+first.title},{entity:"Vice City"},{mission:"甲任務"},{summary:first.summary}]){
    assert.deepEqual(mergeReferences([{...other,...change},first]),[first]);
  }
  assert.equal(mergeReferences([other,first]).length,2);
  assert.equal(new Set(reading.map(r=>r.href)).size,reading.length);
});
