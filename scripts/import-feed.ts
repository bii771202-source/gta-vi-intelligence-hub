/**
 * 匯入 data/feeds.json 中啟用的 RSS / Atom 來源到 data/inbox/。
 * 只讀取網站主動提供的 feed，且只保存標題、網址、日期，不抓內文。
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { runFeedImport, type FeedConfig } from "./import-feed-core.ts";
import { findDuplicate, saveToInbox, today } from "./lib.ts";
import { isTransientIoError, RetryableRequestError, withRetry } from "./retry.ts";


/** 只允許已核准的固定 RSS 網域。 */
const ALLOWED_FEED_HOSTS = new Set([
  "mmoculture.com",
  "tech4gamers.com",
  "gamerant.com",
]);

/** RSS 回應大小上限：2 MiB。 */
const MAX_FEED_BYTES = 2 * 1024 * 1024;

function validateFeedUrl(value: string): void {
  const url = new URL(value);

  if (
    url.protocol !== "https:" ||
    !ALLOWED_FEED_HOSTS.has(url.hostname) ||
    url.username !== "" ||
    url.password !== "" ||
    (url.port !== "" && url.port !== "443")
  ) {
    throw new Error("Feed URL 不符合允許的 HTTPS 網域或連線規則。");
  }
}

async function readFeedText(response: Response): Promise<string> {
  if (!response.body) {
    throw new Error("Feed 回應沒有可讀取的內容。");
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_FEED_BYTES) {
        await reader.cancel();
        throw new Error("Feed 回應超過 2 MB 上限。");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return new TextDecoder("utf-8").decode(bytes);
}

export async function runImportFeed() {
  const feeds = JSON.parse(fs.readFileSync("data/feeds.json", "utf8")) as FeedConfig[];
  const sourceIds = new Set(
    (JSON.parse(fs.readFileSync("data/sources.json", "utf8")) as { id: string }[])
      .map((source) => source.id),
  );

  if (!feeds.some((feed) => feed.enabled)) {
    console.log("data/feeds.json 沒有啟用的來源；本次沒有發出 feed 網路請求。");
  }

  return runFeedImport(feeds, sourceIds, {
  fetchFeed: async (url) => {
    validateFeedUrl(url);

      const response = await withRetry(async () => {
        const result = await fetch(url, {
          headers: { "user-agent": "gta-vi-intelligence-hub feed reader" },
          signal: AbortSignal.timeout(20_000),
          redirect: "error",
        });
        if (result.status === 429 || result.status >= 500) {
          throw new RetryableRequestError(`Feed 暫時失敗：HTTP ${result.status}`);
        }
        return result;
      }, { shouldRetry: isTransientIoError });

    return {
      ok: response.ok,
      status: response.status,
      text: () => readFeedText(response),
    };
  },
  findDuplicate: (url, title) => findDuplicate(url, title) !== null,
  saveToInbox,
  today,
  });
}

async function main() {
  const results = await runImportFeed();
  for (const result of results) {
    if (result.error) {
      console.error(`${result.name}: ${result.error}`);
      process.exitCode = 1;
    } else {
      console.log(`${result.name}: 新增 ${result.added} 筆，重複 ${result.duplicates} 筆`);
    }
  }
}

const invokedPath = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : "";
if (import.meta.url === invokedPath) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
