/**
 * 匯入 data/feeds.json 中啟用的 RSS / Atom 來源到 data/inbox/。
 * 只讀取網站主動提供的 feed，且只保存標題、網址、日期，不抓內文。
 */
import fs from "node:fs";
import { parseFeed } from "./feed.ts";
import { findDuplicate, saveToInbox, today } from "./lib.ts";

interface Feed { name: string; url: string; language: string; enabled: boolean }

const feeds = (JSON.parse(fs.readFileSync("data/feeds.json", "utf8")) as Feed[]).filter((f) => f.enabled);
if (!feeds.length) console.log("data/feeds.json 沒有啟用的來源。確認條款允許後，把 enabled 設為 true。");

for (const feed of feeds) {
  const res = await fetch(feed.url, {
    headers: { "user-agent": "gta-vi-intelligence-hub feed reader" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!res.ok) {
    console.error(`${feed.name}: HTTP ${res.status}`);
    process.exitCode = 1;
    continue;
  }
  let added = 0;
  for (const item of parseFeed(await res.text())) {
    if (!/gta\s*(vi|6)\b|grand theft auto (vi|6)\b/i.test(item.title)) continue;
    if (findDuplicate(item.url, item.title)) continue;
    saveToInbox({ url: item.url, titleOriginal: item.title, language: feed.language, publishedAt: item.publishedAt, retrievedAt: today() });
    added++;
  }
  console.log(`${feed.name}: 新增 ${added} 筆`);
}
