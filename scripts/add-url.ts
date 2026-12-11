/** 用法：npm run add-url -- <網址> "<原始標題>" [語言] */
import { normalizeUrl } from "../src/lib/dedupe.ts";
import { findDuplicate, saveToInbox, today } from "./lib.ts";

const [url, title, language = "en"] = process.argv.slice(2);
if (!url || !title || !/^https?:\/\//i.test(url)) {
  console.error('用法：npm run add-url -- <http(s) 網址> "<原始標題>" [語言]');
  process.exit(1);
}
const duplicate = findDuplicate(url, title);
if (duplicate) {
  console.error(`未新增：${duplicate}`);
  process.exit(1);
}
const file = saveToInbox({ url: normalizeUrl(url), titleOriginal: title, language, publishedAt: null, retrievedAt: today() });
console.log(`已加入待整理清單：${file}`);
