import fs from "node:fs";
import path from "node:path";
import { getEntries } from "../src/lib/data.ts";
import { normalizeUrl, titleSimilarity } from "../src/lib/dedupe.ts";

export const INBOX = path.join(process.cwd(), "data", "inbox");

export interface InboxItem {
  url: string;
  titleOriginal: string;
  language: string;
  publishedAt: string | null;
  retrievedAt: string;
  sourceId?: string;
  summary?: string;
  content?: string;
  note?: string;
}

function readInbox(excludeFile?: string): InboxItem[] {
  if (!fs.existsSync(INBOX)) return [];
  const items: InboxItem[] = [];
  for (const name of fs.readdirSync(INBOX).filter((n) => n.endsWith(".json") && n !== excludeFile)) {
    try {
      items.push(JSON.parse(fs.readFileSync(path.join(INBOX, name), "utf8")) as InboxItem);
    } catch {
      console.warn(`忽略損壞的 Inbox 檔案：${name}`);
    }
  }
  return items;
}

/** 回傳重複原因；沒有重複則回傳 null。 */
export function findDuplicate(url: string, title: string, excludeInboxFile?: string): string | null {
  const target = normalizeUrl(url);
  const known = [
    ...getEntries().flatMap((e) => e.sources.map((s) => ({ ref: e.id, url: s.url, title: s.titleOriginal }))),
    ...readInbox(excludeInboxFile).map((i) => ({ ref: "inbox", url: i.url, title: i.titleOriginal })),
  ];
  for (const k of known) {
    if (!k.url) continue;
    if (normalizeUrl(k.url) === target) return `網址已存在（${k.ref}）`;
    if (title && titleSimilarity(k.title, title) >= 0.85) return `標題與 ${k.ref} 高度相似`;
  }
  return null;
}

export function saveToInbox(item: InboxItem, root = process.cwd()): string {
  if (item.note?.startsWith("phone:")) {
    const dir = path.join(root,"data","inbox");
    fs.mkdirSync(dir,{recursive:true});
    const key = item.note.slice(6).replace(":","-");
    if (!/^[a-f0-9]{40}(?:-[a-f0-9]{64})?$/.test(key)) throw Error("invalid phone receipt");
    const dest = path.join(dir,"phone-"+key+".json");
    if (!fs.existsSync(dest)) {
      fs.writeFileSync(dest+".tmp", JSON.stringify(item,null,2)+"\n",{mode:0o600});
      fs.renameSync(dest+".tmp",dest);
    }
    return path.relative(root,dest);
  }
  fs.mkdirSync(INBOX, { recursive: true });
  const slug = item.titleOriginal.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
  let file = path.join(INBOX, `${item.retrievedAt}-${slug || "item"}.json`);
  for (let n = 2; fs.existsSync(file); n++) file = path.join(INBOX, `${item.retrievedAt}-${slug || "item"}-${n}.json`);
  fs.writeFileSync(file, JSON.stringify(item, null, 2) + "\n");
  return path.relative(process.cwd(), file);
}

export const today = () => new Date().toISOString().slice(0, 10);
