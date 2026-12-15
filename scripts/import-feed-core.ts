import { parseFeed } from "./feed.ts";
import type { InboxItem } from "./lib.ts";

export interface FeedConfig {
  name: string;
  url: string;
  language: string;
  enabled: boolean;
  sourceId?: string;
}

export interface FeedResponse {
  ok: boolean;
  status: number;
  text(): Promise<string>;
}

export interface FeedImportDependencies {
  fetchFeed(url: string): Promise<FeedResponse>;
  findDuplicate(url: string, title: string): boolean;
  saveToInbox(item: InboxItem): unknown;
  today(): string;
}

export interface FeedImportResult {
  name: string;
  added: number;
  error?: string;
}

const GTA_TITLE = /gta\s*(vi|6)\b|grand theft auto\s+(vi|6)\b/i;

const MAX_ITEMS_PER_FEED = 500;
const MAX_TITLE_LENGTH = 300;

function isHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      (url.protocol === "http:" || url.protocol === "https:") &&
      Boolean(url.hostname)
    );
  } catch {
    return false;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function runFeedImport(
  allFeeds: FeedConfig[],
  validSourceIds: ReadonlySet<string>,
  dependencies: FeedImportDependencies,
): Promise<FeedImportResult[]> {
  const feeds = allFeeds.filter((feed) => feed.enabled);

  // 所有來源必須先通過驗證，才允許發出任何網路請求。
  for (const feed of feeds) {
    if (!feed.sourceId || !validSourceIds.has(feed.sourceId)) {
      throw new Error(
        `${feed.name}: sourceId 缺少或不存在於 data/sources.json：${feed.sourceId ?? "未設定"}`,
      );
    }
  }

  const results: FeedImportResult[] = [];

  for (const feed of feeds) {
    try {
      if (!isHttpUrl(feed.url)) {
        throw new Error("Feed URL 無效：只允許有效的 HTTP/HTTPS 網址");
      }

      const response = await dependencies.fetchFeed(feed.url);

      if (!response.ok) {
        results.push({
          name: feed.name,
          added: 0,
          error: `HTTP ${response.status}`,
        });
        continue;
      }

      const xml = await response.text();
      const items = parseFeed(xml);

      if (items.length > MAX_ITEMS_PER_FEED) {
        throw new Error(`Feed 項目超過 ${MAX_ITEMS_PER_FEED} 筆上限`);
      }

      let added = 0;

      for (const item of items) {
        if (item.title.length > MAX_TITLE_LENGTH) continue;
        if (!GTA_TITLE.test(item.title)) continue;
        if (!isHttpUrl(item.url)) continue;
        if (dependencies.findDuplicate(item.url, item.title)) continue;

        dependencies.saveToInbox({
          url: item.url,
          titleOriginal: item.title,
          language: feed.language,
          publishedAt: item.publishedAt,
          retrievedAt: dependencies.today(),
          sourceId: feed.sourceId!,
        });

        added++;
      }

      results.push({ name: feed.name, added });
    } catch (error) {
      // 單一來源失敗只記錄該來源，不影響後續來源。
      results.push({
        name: feed.name,
        added: 0,
        error: errorMessage(error),
      });
    }
  }

  return results;
}
