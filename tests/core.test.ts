import fs from "node:fs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { parseFeed } from "../scripts/feed.ts";
import { runFeedImport, type FeedConfig } from "../scripts/import-feed-core.ts";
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

test("RSS Feed 設定具有有效來源 ID，且預設停用", () => {
  const feeds = JSON.parse(fs.readFileSync("data/feeds.json", "utf8")) as {
    name: string;
    sourceId?: string;
    url: string;
    enabled: boolean;
  }[];
  const sources = JSON.parse(fs.readFileSync("data/sources.json", "utf8")) as {
    id: string;
  }[];

  const sourceIds = new Set(sources.map((source) => source.id));
  const feedNames = new Set<string>();
  const configuredSourceIds = new Set<string>();

  assert.ok(feeds.length > 0);

  for (const feed of feeds) {
    assert.ok(feed.name.trim(), "Feed 名稱不可為空");
    assert.ok(feed.sourceId, `${feed.name} 缺少 sourceId`);
    assert.ok(sourceIds.has(feed.sourceId), `${feed.name} 的 sourceId 不存在`);
    assert.match(feed.url, /^https?:\/\//i, `${feed.name} 網址必須是 HTTP(S)`);
    assert.equal(feed.enabled, false, `${feed.name} 必須預設停用`);
    assert.ok(!feedNames.has(feed.name), `Feed 名稱重複：${feed.name}`);
    assert.ok(!configuredSourceIds.has(feed.sourceId), `Feed sourceId 重複：${feed.sourceId}`);

    feedNames.add(feed.name);
    configuredSourceIds.add(feed.sourceId);
  }
});

test("RSS 匯入：缺少 sourceId 時不發出請求", async () => {
  let fetchCount = 0;

  const feeds: FeedConfig[] = [
    { name: "Missing ID", url: "https://example.test/feed", language: "en", enabled: true },
  ];

  await assert.rejects(
    runFeedImport(feeds, new Set(["valid-source"]), {
      fetchFeed: async () => {
        fetchCount++;
        throw new Error("不應呼叫 fetch");
      },
      findDuplicate: () => false,
      saveToInbox: () => {},
      today: () => "2026-12-14",
    }),
    /sourceId 缺少/,
  );

  assert.equal(fetchCount, 0);
});

test("RSS 匯入：無效 sourceId 時不發出請求", async () => {
  let fetchCount = 0;

  const feeds: FeedConfig[] = [
    { name: "Invalid ID", sourceId: "unknown", url: "https://example.test/feed", language: "en", enabled: true },
  ];

  await assert.rejects(
    runFeedImport(feeds, new Set(["valid-source"]), {
      fetchFeed: async () => {
        fetchCount++;
        throw new Error("不應呼叫 fetch");
      },
      findDuplicate: () => false,
      saveToInbox: () => {},
      today: () => "2026-12-14",
    }),
    /sourceId 缺少或不存在/,
  );

  assert.equal(fetchCount, 0);
});

test("RSS 匯入：成功時保存正確 sourceId", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];

  const feeds: FeedConfig[] = [
    { name: "Test Feed", sourceId: "valid-source", url: "https://example.test/feed", language: "en", enabled: true },
  ];

  const results = await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async () => ({
      ok: true,
      status: 200,
      text: async () => '<rss><item><title>GTA 6 Test Guide</title><link>https://example.test/gta6</link></item></rss>',
    }),
    findDuplicate: () => false,
    saveToInbox: (item) => saved.push(item),
    today: () => "2026-12-14",
  });

  assert.equal(results[0]?.added, 1);
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.sourceId, "valid-source");
  assert.equal(saved[0]?.url, "https://example.test/gta6");
});

test("RSS 匯入：摘要與文章內容會保存至 Inbox", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];
  const feeds: FeedConfig[] = [
    { name: "Test Feed", sourceId: "valid-source", url: "https://example.test/feed", language: "en", enabled: true },
  ];

  await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async () => ({
      ok: true,
      status: 200,
      text: async () => `<rss><item><title>GTA 6 Test Guide</title><link>https://example.test/guide</link><description>攻略摘要</description><content:encoded><![CDATA[完整攻略內容]]></content:encoded></item></rss>`,
    }),
    findDuplicate: () => false,
    saveToInbox: (item) => saved.push(item),
    today: () => "2026-12-14",
  });

  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.summary, "攻略摘要");
  assert.equal(saved[0]?.content, "完整攻略內容");
});

test("RSS 匯入：HTTP 失敗時不保存資料", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];

  const feeds: FeedConfig[] = [
    { name: "Failed Feed", sourceId: "valid-source", url: "https://example.test/feed", language: "en", enabled: true },
  ];

  const results = await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async () => ({
      ok: false,
      status: 503,
      text: async () => "",
    }),
    findDuplicate: () => false,
    saveToInbox: (item) => saved.push(item),
    today: () => "2026-12-14",
  });

  assert.equal(results[0]?.error, "HTTP 503");
  assert.equal(results[0]?.added, 0);
  assert.equal(saved.length, 0);
});

test("RSS 匯入：單一來源網路失敗不影響後續來源", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];
  const feeds: FeedConfig[] = [
    {
      name: "Broken Feed",
      sourceId: "valid-source",
      url: "https://broken.test/feed",
      language: "en",
      enabled: true,
    },
    {
      name: "Healthy Feed",
      sourceId: "valid-source",
      url: "https://healthy.test/feed",
      language: "en",
      enabled: true,
    },
  ];

  const results = await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async (url) => {
      if (url.includes("broken")) throw new Error("network timeout");

      return {
        ok: true,
        status: 200,
        text: async () =>
          '<rss><item><title>GTA 6 Healthy Guide</title><link>https://healthy.test/gta6</link></item></rss>',
      };
    },
    findDuplicate: () => false,
    saveToInbox: (item) => saved.push(item),
    today: () => "2026-12-14",
  });

  assert.match(results[0]?.error ?? "", /network timeout/);
  assert.equal(results[1]?.added, 1);
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.sourceId, "valid-source");
});

test("RSS 匯入：無效 Feed URL 不發出請求", async () => {
  let fetchCount = 0;
  const feeds: FeedConfig[] = [
    {
      name: "Invalid URL",
      sourceId: "valid-source",
      url: "javascript:alert(1)",
      language: "en",
      enabled: true,
    },
  ];

  const results = await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async () => {
      fetchCount++;
      throw new Error("不應呼叫 fetch");
    },
    findDuplicate: () => false,
    saveToInbox: () => {},
    today: () => "2026-12-14",
  });

  assert.equal(fetchCount, 0);
  assert.match(results[0]?.error ?? "", /Feed URL 無效/);
});

test("RSS 匯入：格式錯誤的文章 URL 不寫入 Inbox", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];
  const feeds: FeedConfig[] = [
    {
      name: "Test Feed",
      sourceId: "valid-source",
      url: "https://example.test/feed",
      language: "en",
      enabled: true,
    },
  ];

  const results = await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async () => ({
      ok: true,
      status: 200,
      text: async () =>
        '<rss><item><title>GTA 6 Invalid Link</title><link>https://%</link></item></rss>',
    }),
    findDuplicate: () => false,
    saveToInbox: (item) => saved.push(item),
    today: () => "2026-12-14",
  });

  assert.equal(results[0]?.added, 0);
  assert.equal(saved.length, 0);
});

test("XML Parser：超過 2 MiB 的 XML 必須拒絕", () => {
  const oversizedXml = `<rss>${" ".repeat(2 * 1024 * 1024)}</rss>`;

  assert.throws(
    () => parseFeed(oversizedXml),
    /超過 2 MiB 上限/,
  );
});

test("XML Parser：格式錯誤的 XML 必須回報錯誤", () => {
  assert.throws(
    () => parseFeed("<rss><channel><item></channel></rss>"),
    /XML 格式錯誤/,
  );
});

test("XML Parser：拒絕 DOCTYPE 與 ENTITY 宣告", () => {
  assert.throws(
    () => parseFeed(
      '<!DOCTYPE rss [<!ENTITY x "unsafe">]><rss><channel /></rss>',
    ),
    /DOCTYPE 或 ENTITY/,
  );
});

test("RSS 匯入：單一來源 XML 格式錯誤不影響後續來源", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];

  const feeds: FeedConfig[] = [
    {
      name: "Malformed Feed",
      sourceId: "valid-source",
      url: "https://broken.test/feed",
      language: "en",
      enabled: true,
    },
    {
      name: "Healthy Feed",
      sourceId: "valid-source",
      url: "https://healthy.test/feed",
      language: "en",
      enabled: true,
    },
  ];

  const results = await runFeedImport(feeds, new Set(["valid-source"]), {
    fetchFeed: async (url) => ({
      ok: true,
      status: 200,
      text: async () =>
        url.includes("broken")
          ? "<rss><channel><item></channel></rss>"
          : '<rss><channel><item><title>GTA 6 Valid Guide</title><link>https://healthy.test/gta6</link></item></channel></rss>',
    }),
    findDuplicate: () => false,
    saveToInbox: (item) => saved.push(item),
    today: () => "2026-12-15",
  });

  assert.match(results[0]?.error ?? "", /XML 格式錯誤/);
  assert.equal(results[1]?.added, 1);
  assert.equal(saved.length, 1);
});


test("RSS 匯入：超過 500 筆項目時拒絕整個來源", async () => {
  let savedCount = 0;
  const entries = Array.from(
    { length: 501 },
    (_, i) =>
      `<item><title>GTA 6 Guide ${i}</title><link>https://example.test/${i}</link></item>`,
  ).join("");

  const results = await runFeedImport(
    [{
      name: "Large Feed",
      sourceId: "valid-source",
      url: "https://example.test/feed",
      language: "en",
      enabled: true,
    }],
    new Set(["valid-source"]),
    {
      fetchFeed: async () => ({
        ok: true,
        status: 200,
        text: async () => `<rss><channel>${entries}</channel></rss>`,
      }),
      findDuplicate: () => false,
      saveToInbox: () => { savedCount++; },
      today: () => "2026-12-15",
    },
  );

  assert.match(results[0]?.error ?? "", /超過 500 筆上限/);
  assert.equal(results[0]?.added, 0);
  assert.equal(savedCount, 0);
});

test("RSS 匯入：超過 300 字元的標題不寫入 Inbox", async () => {
  let savedCount = 0;
  const longTitle = `GTA 6 ${"A".repeat(295)}`;

  const results = await runFeedImport(
    [{
      name: "Long Title Feed",
      sourceId: "valid-source",
      url: "https://example.test/feed",
      language: "en",
      enabled: true,
    }],
    new Set(["valid-source"]),
    {
      fetchFeed: async () => ({
        ok: true,
        status: 200,
        text: async () =>
          `<rss><channel><item><title>${longTitle}</title><link>https://example.test/long</link></item></channel></rss>`,
      }),
      findDuplicate: () => false,
      saveToInbox: () => { savedCount++; },
      today: () => "2026-12-15",
    },
  );

  assert.equal(results[0]?.added, 0);
  assert.equal(savedCount, 0);
});


test("RSS 匯入：正確辨識 GTA VI 與 GTA 6 標題", async () => {
  const savedTitles: string[] = [];
  const titles = [
    "GTA VI guide",
    "GTA 6 update",
    "GTA6 news",
    "Grand Theft Auto VI guide",
    "Grand Theft Auto 6 update",
    "GTA *VI guide",
    "Red Dead Redemption 2 news",
  ];

  const itemsXml = titles.map((title, index) =>
    `<item><title>${title}</title><link>https://example.test/${index}</link></item>`
  ).join("");

  const results = await runFeedImport(
    [{
      name: "Title Matching Feed",
      sourceId: "valid-source",
      url: "https://example.test/feed",
      language: "en",
      enabled: true,
    }],
    new Set(["valid-source"]),
    {
      fetchFeed: async () => ({
        ok: true,
        status: 200,
        text: async () => `<rss><channel>${itemsXml}</channel></rss>`,
      }),
      findDuplicate: () => false,
      saveToInbox: (item) => { savedTitles.push(item.titleOriginal); },
      today: () => "2026-12-15",
    },
  );

  assert.equal(results[0]?.added, 2);
  assert.deepEqual(savedTitles, [
    "GTA VI guide",
    "Grand Theft Auto VI guide",
  ]);
});

test("RSS 匯入：標題未提 GTA 6 但內文是攻略仍收錄，更新新聞排除", async () => {
  const saved: string[] = [];
  const xml = `<rss><channel>
    <item><title>Hidden Secrets and Locations Guide</title><link>https://example.test/guide</link><description>GTA 6攻略：隱藏地點與收集品位置</description></item>
    <item><title>Gaming Industry Update</title><link>https://example.test/update</link><description>GTA 6 latest update and patch notes</description></item>
    <item><title>GTA 6 Money Making Guide</title><link>https://example.test/money-guide</link><description>攻略介紹賺錢方法，也提到 latest update and patch notes。</description></item>
  </channel></rss>`;

  const results = await runFeedImport(
    [{ name: "Content Feed", sourceId: "valid-source", url: "https://example.test/feed", language: "en", enabled: true }],
    new Set(["valid-source"]),
    {
      fetchFeed: async () => ({ ok: true, status: 200, text: async () => xml }),
      findDuplicate: () => false,
      saveToInbox: (item) => { saved.push(item.titleOriginal); },
      today: () => "2026-12-15",
    },
  );

  assert.equal(results[0]?.added, 2);
  assert.deepEqual(saved, ["Hidden Secrets and Locations Guide", "GTA 6 Money Making Guide"]);
});

test("RSS 匯入：重複文章不得再次寫入 Inbox", async () => {
  let saveCount = 0;

  const results = await runFeedImport(
    [{
      name: "Duplicate Test Feed",
      sourceId: "valid-source",
      url: "https://example.test/feed",
      language: "en",
      enabled: true,
    }],
    new Set(["valid-source"]),
    {
      fetchFeed: async () => ({
        ok: true,
        status: 200,
        text: async () =>
          '<rss><channel><item><title>GTA 6 Guide</title><link>https://example.test/gta6</link></item></channel></rss>',
      }),
      findDuplicate: () => true,
      saveToInbox: () => {
        saveCount++;
      },
      today: () => "2026-12-15",
    },
  );

  assert.equal(results[0]?.added, 0);
  assert.equal(saveCount, 0);
});

test("RSS 匯入：拒絕非 Feed 來源網域的文章 URL", async () => {
  const saved: import("../scripts/lib.ts").InboxItem[] = [];
  const results = await runFeedImport(
    [{
      name: "Domain Test Feed",
      sourceId: "valid-source",
      url: "https://example.test/feed",
      language: "en",
      enabled: true,
    }],
    new Set(["valid-source"]),
    {
      fetchFeed: async () => ({
        ok: true,
        status: 200,
        text: async () =>
          '<rss><channel><item><title>GTA 6 guide valid</title><link>https://example.test/news</link></item><item><title>GTA 6 guide external</title><link>https://other.test/news</link></item></channel></rss>',
      }),
      findDuplicate: () => false,
      saveToInbox: (item) => saved.push(item),
      today: () => "2026-12-15",
    },
  );
  assert.equal(results[0]?.added, 1);
  assert.equal(saved.length, 1);
  assert.equal(saved[0]?.url, "https://example.test/news");
});

test("解析 RSS 與 Atom 的摘要及文章內容", () => {
  const rss = `<rss><channel><item><title>GTA 6 Guide</title><link>https://a.test/1</link><description>攻略摘要</description><content:encoded><![CDATA[完整攻略內容]]></content:encoded></item></channel></rss>`;
  const atom = `<feed><entry><title>GTA 6 Tips</title><link href="https://a.test/2"/><summary>Atom 摘要</summary><content>Atom 文章內容</content></entry></feed>`;

  const rssItem = parseFeed(rss)[0];
  const atomItem = parseFeed(atom)[0];

  assert.equal(rssItem?.summary, "攻略摘要");
  assert.equal(rssItem?.content, "完整攻略內容");
  assert.equal(atomItem?.summary, "Atom 摘要");
  assert.equal(atomItem?.content, "Atom 文章內容");
});
