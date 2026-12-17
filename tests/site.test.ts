import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getEntries, getPublicEntries } from "../src/lib/data.ts";
import { guideHash, isApproved, parseGuide, selectPublicGuides } from "../src/lib/guides.ts";
import { visibleCategories } from "../src/lib/categories.ts";
import { searchDocs } from "../src/lib/search.ts";
import { buildSiteDocs, getSiteDocs, guidesReferencing, latestUpdates, toPlainText } from "../src/lib/siteIndex.ts";
import type { Entry, Guide } from "../src/lib/types.ts";

const sample = { ...getEntries()[0]!, locations: ["Test fixture location"] };
const entries: Entry[] = [sample];

// 測試用的假攻略；核准欄位只存在於測試，不代表任何真實審核。
const draft: Guide = {
  slug: "test-guide",
  title: "測試攻略",
  summary: "摘要",
  category: "tips",
  updatedAt: "2026-01-02",
  refs: [sample.id],
  body: "## 測試段落\n\n| 存放位置 | 結果 |\n|---|---|\n| 表格儲存格 | 保留 |\n",
};
const approve = (g: Guide): Guide => ({ ...g, approvedBy: "tester", approvedAt: "2026-01-02", approvedHash: guideHash(g) });
const approved = approve(draft);
const docs = buildSiteDocs(entries, [approved]);
const hrefs = (query: string) => searchDocs(docs, query).map((d) => d.href);

test("不存在的 refs ID 會自動隔離，不影響其他攻略", () => {
  const broken = { ...draft, refs: [sample.id, "no-such-entry"] };
  assert.deepEqual(selectPublicGuides([broken], entries), []);
  assert.ok(!buildSiteDocs(entries, [broken]).some((d) => d.type === "guide"));
});

test("有效引用的攻略不需人工核准即可自動公開", () => {
  assert.equal(selectPublicGuides([draft], entries).length, 1);
  assert.ok(buildSiteDocs(entries, [draft]).some((d) => d.type === "guide"));
  assert.equal(selectPublicGuides([approved], entries).length, 1);
});

test("內容 hash 仍可偵測修改，但不再阻擋自動發布", () => {
  const edited = { ...approved, body: `${approved.body}多一句。` };
  assert.throws(() => isApproved(edited), /內容在核准後已變動/);
  assert.ok(buildSiteDocs(entries, [edited]).some((d) => d.type === "guide"));
});

test("核准後修改檔名或任一重要欄位必須失效", () => {
  const changes: Partial<Guide>[] = [
    { slug: "renamed" },
    { title: "改標題" },
    { summary: "改摘要" },
    { category: "money" },
    { updatedAt: "2026-01-01" },
    { refs: [] },
  ];
  for (const change of changes) {
    assert.throws(() => isApproved({ ...approved, ...change }), /內容在核准後已變動/, JSON.stringify(change));
  }
});

test("換行格式不同不影響核准", () => {
  assert.equal(isApproved({ ...approved, body: approved.body.replace(/\n/g, "\r\n") }), true);
});

test("核准欄位缺任一欄必須失敗", () => {
  for (const key of ["approvedBy", "approvedAt", "approvedHash"] as const) {
    assert.throws(() => isApproved({ ...approved, [key]: undefined }), /三欄必須齊全/, key);
  }
});

test("核准日期早於更新日期必須失敗", () => {
  assert.throws(() => isApproved({ ...approved, approvedAt: "2026-01-01" }), /早於更新日/);
});

test("日期錯誤、空白核准人、錯誤 hash 格式與拼錯欄位必須失敗", () => {
  const file = (extra: string) =>
    `---\ntitle: t\nsummary: s\ncategory: tips\nupdatedAt: "2026-01-02"\nrefs: []\n${extra}\n---\n內文\n`;
  for (const extra of [
    'approvedAt: "2026-02-30"',
    'approvedAt: "2026/01/02"',
    "approvedAt: 2026-01-02",
    'approvedBy: "  "',
    'approvedHash: "abc"',
    "approvedby: tester",
  ]) {
    assert.throws(() => parseGuide("x", file(extra)), /格式錯誤/, extra);
  }
});

test("搜尋索引、分類與 sitemap 候選只包含具有 locations 或 mapInfo 的情報", () => {
  const eligible: Entry[] = [
    { ...sample, id: "eligible-location", category: "locations", credibility: "X", verificationStatus: "pending", expired: { note: "expired" } },
    { ...sample, id: "eligible-map", locations: undefined, mapInfo: { region: "Test fixture region" }, credibility: undefined, verificationStatus: undefined },
  ];
  const excluded: Entry[] = [
    { ...sample, id: "excluded-empty", locations: [" "], mapInfo: { coordinates: [] } },
  ];

  const intelDocs = buildSiteDocs([...eligible, ...excluded], []).filter((doc) => doc.type === "intel");
  assert.deepEqual(intelDocs.map((doc) => doc.id), ["eligible-location", "eligible-map"]);
  assert.equal(searchDocs(intelDocs, "Test fixture region").length, 1);
  assert.ok(visibleCategories([...eligible, ...excluded]).some((category) => category.slug === "locations"));

  const sitemapSource = fs.readFileSync(path.join("src", "app", "sitemap.ts"), "utf8");
  const categorySource = fs.readFileSync(path.join("src", "app", "category", "[slug]", "page.tsx"), "utf8");
  const homeSource = fs.readFileSync(path.join("src", "app", "page.tsx"), "utf8");
  assert.match(sitemapSource, /getPublicEntries\(\)/);
  assert.match(categorySource, /getPublicEntries\(\)/);
  assert.match(homeSource, /getPublicEntries\(\)/);

  for (const entry of eligible) {
    const guide = { ...draft, refs: [entry.id] };
    assert.doesNotThrow(() => selectPublicGuides([guide], [...eligible]), entry.id);
  }
  const blockedGuide = { ...draft, refs: [excluded[0]!.id] };
  assert.deepEqual(selectPublicGuides([blockedGuide], excluded), []);
});

test("既有地點情報的中英文名稱都能由全站索引搜尋", () => {
  const locationEntries = getPublicEntries().filter((entry) => [
    "location-leonida", "location-vice-city", "presidential-bunker-easter-egg",
  ].includes(entry.id));
  const intelDocs = buildSiteDocs(locationEntries, []).filter((doc) => doc.type === "intel");
  for (const query of ["Leonida", "雷歐奈達州", "Vice City", "罪惡市", "The President’s Secret Bunker", "總統秘密地堡"]) {
    assert.ok(searchDocs(intelDocs, query).length > 0, `搜尋不到 ${query}`);
  }
  const bunker = intelDocs.find((doc) => doc.id === "presidential-bunker-easter-egg")!;
  assert.match(`${bunker.body} ${bunker.summaryZh}`, /地點描述，非正式地名/);
});

test("可用攻略標題、內文與表格文字找到攻略", () => {
  for (const query of ["測試攻略", "測試段落", "存放位置", "表格儲存格"]) {
    assert.ok(hrefs(query).includes("/guides/test-guide/"), query);
  }
});

test("連結網址不進入內文索引", () => {
  assert.equal(toPlainText("見 [來源](https://example.com/secret) 與 **重點**"), "見 來源 與 重點");
  assert.ok(!docs.some((d) => d.body?.includes("http")));
});

test("攻略不自行給可信度，查證狀態來自引用情報", () => {
  const guide = docs.find((d) => d.type === "guide")!;
  assert.equal(guide.grade, undefined);
  assert.match(
    guide.verification,
    /^引用情報：(已核實|部分核實|尚未獲得可靠證實) 1 筆$/,
  );
});

test("最新更新依日期由新到舊", () => {
  const dates = latestUpdates(docs, docs.length).map((d) => d.updatedAt);
  assert.deepEqual(dates, [...dates].sort().reverse());
});

test("情報與攻略的關聯是雙向的", () => {
  assert.deepEqual(guidesReferencing(sample.id, [approved]).map((g) => g.slug), ["test-guide"]);
  assert.deepEqual(guidesReferencing("no-such-entry", [approved]), []);
});

test("repo 內的實際內容可建立索引", () => {
  assert.equal(
    getSiteDocs().filter((d) => d.type === "intel").length,
    getPublicEntries().length,
  );
});

test("符合發布條件的任務會進入搜尋索引，且可被攻略引用", () => {
  const mission: Entry = {
    ...sample,
    id: "mission-with-steps",
    category: "main-missions",
    chapter: "未標示",
    sources: [{
      ...sample.sources[0]!,
      sourceRef: "mission-source",
      readStatus: "full_content",
    }],
    ai: {
      ...sample.ai,
      steps: [{
        title: "測試任務步驟",
        description: "依可讀來源整理的測試步驟",
        sourceIds: ["mission-source"],
      }],
    },
  };

  const missionDocs = buildSiteDocs([...entries, mission], []);
  assert.ok(missionDocs.some((doc) => doc.id === mission.id));

  const missionGuide = { ...draft, refs: [mission.id] };
  assert.doesNotThrow(() => selectPublicGuides([missionGuide], [...entries, mission]));
});

test("src 與 scripts 不使用 data.ts 未檢查的 getGuides", () => {
  for (const root of ["src", "scripts"]) {
    for (const file of fs.readdirSync(root, { recursive: true, encoding: "utf8" })) {
      const full = path.join(root, file);
      if (!/\.tsx?$/.test(full) || full === path.join("src", "lib", "data.ts")) continue;
      // guides.ts 只在說明文字提到它
      const code = fs.readFileSync(full, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
      assert.doesNotMatch(code, /\bgetGuides\b/, full);
    }
  }
});
