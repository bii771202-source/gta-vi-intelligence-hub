import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFeed } from "../scripts/feed.ts";
import { normalizeUrl, titleSimilarity } from "../src/lib/dedupe.ts";
import { searchDocs, type SearchDoc } from "../src/lib/search.ts";

test("追蹤參數、www、結尾斜線不影響重複判斷", () => {
  assert.equal(normalizeUrl("http://www.example.com/a/?utm_source=x#top"), normalizeUrl("https://example.com/a"));
  assert.equal(normalizeUrl("https://youtu.be/abc?si=1"), normalizeUrl("https://www.youtube.com/watch?v=abc"));
  assert.notEqual(normalizeUrl("https://youtube.com/watch?v=a"), normalizeUrl("https://youtube.com/watch?v=b"));
});

test("標題相似度", () => {
  assert.equal(titleSimilarity("GTA 6 Money Guide", "gta 6 money guide!"), 1);
  assert.ok(titleSimilarity("GTA 6 Money Guide", "Vehicle list") < 0.2);
});

test("中英文搜尋，所有關鍵字都要命中", () => {
  const doc: SearchDoc = { id: "a", titleZh: "消音器攻略", titleOriginal: "Suppressor guide", summaryZh: "在 Ammu-Nation 購買", category: "weapons", tags: ["武器"], grade: "C" };
  assert.equal(searchDocs([doc], "消音").length, 1);
  assert.equal(searchDocs([doc], "SUPPRESSOR ammu").length, 1);
  assert.equal(searchDocs([doc], "消音 直升機").length, 0);
});

test("解析 RSS 與 Atom", () => {
  const rss = `<rss><item><title><![CDATA[GTA VI & more]]></title><link>https://a.test/1</link><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item></rss>`;
  const atom = `<feed><entry><title>GTA 6 &amp; tips</title><link href="https://a.test/2"/><updated>2026-12-09T00:00:00Z</updated></entry></feed>`;
  assert.deepEqual(parseFeed(rss), [{ title: "GTA VI & more", url: "https://a.test/1", publishedAt: "2026-12-08" }]);
  assert.equal(parseFeed(atom)[0]?.title, "GTA 6 & tips");
});
