import {groupFor,label,topic} from "./library.ts";
/** 只在建置時執行：把已通過發布檢查的情報與攻略整理成搜尋、最新更新與關聯資料。 */
import { marked, type Token, type Tokens } from "marked";
import { getEntries, toPublishInput } from "./data.ts";
import { getPublicGuides, readGuides, selectPublicGuides } from "./guides.ts";
import { getPublishWarnings, publishBlocker } from "./publish.ts";
import type { SiteDoc } from "./search.ts";
import { getCommunityDocs } from "./community.ts";
import { spatialDetails } from "./spatial.ts";
import { VERIFICATION_LABEL, type Entry, type Guide } from "./types.ts";

function textOf(token: Token): string {
  if (token.type === "table") {
    const table = token as Tokens.Table;
    return [table.header, ...table.rows].flat().map((cell) => cell.tokens.map(textOf).join("")).join(" ");
  }
  if (token.type === "list") return (token as Tokens.List).items.map(textOf).join(" ");
  if ("tokens" in token && token.tokens) return token.tokens.map(textOf).join(token.type === "list_item" ? " " : "");
  if (token.type === "space" || token.type === "br") return " ";
  return "text" in token ? String(token.text) : "";
}

/** Markdown 轉純文字；連結只保留文字，不讓網址被搜到。 */
export function toPlainText(markdown: string): string {
  return marked.lexer(markdown).map(textOf).join(" ").replace(/\s+/g, " ").trim();
}

const verificationOf = (e: Entry) => (e.verificationStatus ? VERIFICATION_LABEL[e.verificationStatus] : "未設定");

/** 攻略沒有自己的查證狀態，只彙整它引用的情報，不另行判定。 */
export function guideVerification(guide: Guide, entries: Entry[]): string {
  const counts = new Map<string, number>();
  for (const e of entries.filter((x) => guide.refs.includes(x.id))) {
    counts.set(verificationOf(e), (counts.get(verificationOf(e)) ?? 0) + 1);
  }
  if (!counts.size) return "未引用情報";
  return `引用情報：${[...counts].map(([label, n]) => `${label} ${n} 筆`).join("、")}`;
}

export function buildSiteDocs(allEntries: Entry[], allGuides: Guide[]): SiteDoc[] {
  // 讀檔層已經擋過一次；索引是公開輸出，這裡再檢查一次。
  const entries = allEntries.filter((e) => publishBlocker(toPublishInput(e)) === null);
  const guides: SiteDoc[] = selectPublicGuides(allGuides, entries).map((g) => ({
    type: "guide",
    id: g.slug,
    href: `/guides/${g.slug}/`,
    titleZh: g.title,
    titleOriginal: "",
    summaryZh: g.summary,
    body: [toPlainText(g.body),groupFor(g.category)[1],label(g.category)].join(" "),
    category: g.category,
    tags: [],
    verification: guideVerification(g, entries),
    updatedAt: g.updatedAt,
  }));
  const intel: SiteDoc[] = entries.map((e) => {
    const spatialText = spatialDetails(e)
      .map(({ label, value }) => `${label}：${value}`)
      .join("\n");
    return {
      type: "intel",
      id: e.id,
      href: `/intel/${e.id}/`,
      titleZh: e.titleZh,
      shopItems:e.category==="clothing"||e.category==="accessories" ? (e.spatialEvidence??[]).flatMap(ev=>{
        const m=ev.evidenceQuote?.match(/(?:^|[。；])單品[：:]([^，。；]{1,24})，店家[：:]([^，。；]{1,24})，價格[：:]\$([1-9]\d{0,6})(?:[。；]|$)/);
        return m&&m[2]===ev.value?[[m[1],m[2],Number(m[3])] as [string,string,number]]:[];
      }):[],
      referenceUrls:e.sources.filter(s=>["oplay","entertainment14"].includes(s.sourceId)).map(s=>decodeURI(s.url)),
      titleOriginal: e.sources.map((s) => s.titleOriginal).join(" "),
      summaryZh: [e.summaryZh, spatialText].filter(Boolean).join("\n"),
      body: [spatialText,...(e.id.startsWith("intake-guide-")?e.verifiedClaims.map(c=>c.text):[]), groupFor(e.category)[1], label(e.category),topic(e,e.chapter)].join(" "),
      category: e.category,
      tags: e.tags,
      grade: e.credibility,
      verification: verificationOf(e),
      updatedAt: e.updatedAt,
      warnings: getPublishWarnings(e),
    };
  });
  return [...guides, ...intel, ...getCommunityDocs()];
}

export const getSiteDocs = (): SiteDoc[] => buildSiteDocs(getEntries(), readGuides());

/** 更新日期新到舊；同一天維持攻略在前、情報依原順序。 */
export function latestUpdates(docs: SiteDoc[], limit: number): SiteDoc[] {
  return [...docs].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, limit);
}

export function guidesReferencing(entryId: string, guides: Guide[] = getPublicGuides()): Guide[] {
  return guides.filter((g) => g.refs.includes(entryId));
}
