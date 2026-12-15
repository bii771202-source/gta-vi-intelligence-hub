import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { getEntries } from "../src/lib/data.ts";
import { guideHash, isApproved, parseGuide, selectPublicGuides } from "../src/lib/guides.ts";
import { searchDocs } from "../src/lib/search.ts";
import { buildSiteDocs, getSiteDocs, guidesReferencing, latestUpdates, toPlainText } from "../src/lib/siteIndex.ts";
import type { Entry, Guide } from "../src/lib/types.ts";

const entries = getEntries();
const sample = entries[0]!;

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

test("不存在的 refs ID 必須失敗，草稿也一樣", () => {
  for (const guide of [draft, approved]) {
    const broken = { ...guide, refs: [sample.id, "no-such-entry"] };
    assert.throws(() => selectPublicGuides([broken], entries), /no-such-entry/);
    assert.throws(() => buildSiteDocs(entries, [broken]), /no-such-entry/);
  }
});

test("未核准攻略不得進入公開清單與索引", () => {
  assert.deepEqual(selectPublicGuides([draft], entries), []);
  assert.ok(!buildSiteDocs(entries, [draft]).some((d) => d.type === "guide"));
  assert.equal(selectPublicGuides([approved], entries).length, 1);
});

test("核准後修改正文必須失效", () => {
  const edited = { ...approved, body: `${approved.body}多一句。` };
  assert.throws(() => isApproved(edited), /內容在核准後已變動/);
  assert.throws(() => buildSiteDocs(entries, [edited]), /內容在核准後已變動/);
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

test("D 級與 unverified 可公開；X 級、pending、過期資料不得公開或被引用", () => {
  const blocked: Entry[] = [
    { ...sample, id: "blocked-d", credibility: "D", verificationStatus: "unverified" },
    { ...sample, id: "blocked-x", credibility: "X", verificationStatus: "unverified" },
    { ...sample, id: "blocked-pending", verificationStatus: "pending" },
    { ...sample, id: "blocked-unverified", verificationStatus: "unverified" },
    { ...sample, id: "blocked-expired", expired: { note: "舊" } },
  ];

  const ids = buildSiteDocs([...entries, ...blocked], []).map((d) => d.id);

  assert.deepEqual(ids, [
    ...entries.map((e) => e.id),
    "blocked-d",
    "blocked-unverified",
  ]);

  for (const entry of blocked) {
    const guide = { ...draft, refs: [entry.id] };

    const isPublicByPolicy =
      !entry.expired &&
      entry.credibility !== "X" &&
      (entry.credibility === "D" || entry.verificationStatus === "unverified");

    if (isPublicByPolicy) {
      assert.doesNotThrow(
        () => selectPublicGuides([guide], [...entries, entry]),
        entry.id,
      );
    } else {
      assert.throws(
        () => selectPublicGuides([guide], [...entries, entry]),
        /不可公開/,
        entry.id,
      );
    }
  }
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
  assert.equal(getSiteDocs().filter((d) => d.type === "intel").length, entries.length);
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
