/**
 * 攻略的唯一讀取與公開入口（只在建置時執行）。content/guides 的 Markdown 要經人工核准才可公開：
 * frontmatter 必須有 approvedBy、approvedAt、approvedHash，且 hash 與目前內容一致。
 * 不使用 data.ts 的 getGuides()：它不驗證欄位，也不檢查核准。
 */
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import { getEntries, toPublishInput } from "./data.ts";
import { publishBlocker } from "./publish.ts";
import { guideSchema, type Entry, type Guide } from "./types.ts";

export function parseGuide(slug: string, text: string): Guide {
  const { data, content } = matter(text);
  const result = guideSchema.safeParse(data);
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`content/guides/${slug}.md 格式錯誤 — ${issues}`);
  }
  return { ...result.data, slug, body: content };
}

/** 全部攻略，含草稿。公開輸出不可直接使用這個函式的結果。 */
export function readGuides(): Guide[] {
  const dir = path.join(process.cwd(), "content", "guides");
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith(".md"))
    .sort()
    .map((name) => parseGuide(name.replace(/\.md$/, ""), fs.readFileSync(path.join(dir, name), "utf8")));
}

/** 核准所綁定的內容：檔名、正文與所有非核准欄位。換行格式 (CRLF/LF) 不影響結果。 */
export function guideHash(guide: Guide): string {
  const { slug, title, summary, category, updatedAt, refs, body } = guide;
  const content = [slug, title, summary, category, updatedAt, refs, body.replace(/\r\n/g, "\n")];
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

/** 三欄都沒有 → 草稿（false）。不完整、日期早於更新日或內容不符 → 丟錯，不靜默處理。 */
export function isApproved(guide: Guide): boolean {
  const { approvedBy, approvedAt, approvedHash, updatedAt, slug } = guide;
  if (approvedBy === undefined && approvedAt === undefined && approvedHash === undefined) return false;
  const fail = (why: string): never => {
    throw new Error(`content/guides/${slug}.md 核准紀錄無效：${why}`);
  };
  if (approvedBy === undefined || approvedAt === undefined || approvedHash === undefined) {
    return fail("approvedBy、approvedAt、approvedHash 三欄必須齊全");
  }
  if (approvedAt < updatedAt) fail(`核准日 ${approvedAt} 早於更新日 ${updatedAt}`);
  const current = guideHash(guide);
  if (approvedHash !== current) fail(`內容在核准後已變動，需重新審核（目前內容 hash：${current}）`);
  return true;
}

/** 所有攻略（含草稿）引用的 ID 都必須是通過發布檢查的情報。 */
export function assertGuideRefs(guides: Guide[], entries: Entry[]): void {
  const publishable = new Set(entries.filter((e) => publishBlocker(toPublishInput(e)) === null).map((e) => e.id));
  const problems = guides.flatMap((g) => {
    const bad = g.refs.filter((ref) => !publishable.has(ref));
    return bad.length ? [`content/guides/${g.slug}.md 引用了不存在或不可公開的 ID：${bad.join(", ")}`] : [];
  });
  if (problems.length) throw new Error(problems.join("\n"));
}

export function selectPublicGuides(guides: Guide[], entries: Entry[]): Guide[] {
  const publishable = new Set(
    entries
      .filter((entry) => publishBlocker(toPublishInput(entry)) === null)
      .map((entry) => entry.id),
  );

  // 自動發布有有效情報引用的攻略；空引用或含不可公開引用者自動隔離。
  return guides.filter(
    (guide) =>
      guide.refs.length > 0 &&
      guide.refs.every((ref) => publishable.has(ref)),
  );
}

export function getPublicGuides(): Guide[] {
  return selectPublicGuides(readGuides(), getEntries());
}
