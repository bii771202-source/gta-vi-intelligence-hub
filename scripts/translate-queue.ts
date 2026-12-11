/**
 * 列出待翻譯整理的項目。不呼叫任何付費 API：
 * 把輸出交給 Claude Code，依 docs/data-schema.md 建立 raw / ai / entries 三個檔案。
 */
import fs from "node:fs";
import path from "node:path";
import { INBOX } from "./lib.ts";

const files = fs.existsSync(INBOX) ? fs.readdirSync(INBOX).filter((n) => n.endsWith(".json")) : [];
if (!files.length) console.log("沒有待整理的項目。");
for (const name of files) {
  const item = JSON.parse(fs.readFileSync(path.join(INBOX, name), "utf8")) as { titleOriginal: string; url: string };
  console.log(`- data/inbox/${name}\n  ${item.titleOriginal}\n  ${item.url}`);
}
