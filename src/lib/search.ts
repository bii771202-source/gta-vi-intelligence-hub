import { normalizeLabels } from "./places.ts";
import type { CategorySlug, Grade } from "./types";

export interface SearchDoc {
  id: string;
  titleZh: string;
  titleOriginal: string;
  summaryZh: string;
  category: CategorySlug;
  tags: string[];
  /** 攻略沒有自己的可信度，不給等級。 */
  grade?: Grade;
  /** 內文純文字，只用於比對。 */
  body?: string;
}

/** 全站搜尋結果：情報與攻略共用。 */
export interface SiteDoc extends SearchDoc {
  referenceUrls?:string[];
  shopItems?:[string,string,number][];
  type: "intel" | "guide" | "community";
  href: string;
  verification: string;
  updatedAt: string;
  warnings?: string[];
  dateLabel?: string;
}

const fold = (s: string) => normalizeLabels(s.normalize("NFKC")).toLowerCase();

/** 每個關鍵字都要命中；標題與標籤的權重高於摘要。中文以子字串比對。 */
export function searchDocs<T extends SearchDoc>(docs: T[], query: string): T[] {
  const terms = fold(query).split(/\s+/).filter(Boolean);
  if (!terms.length) return docs;
  return docs
    .map((doc) => {
      const fields: [string, number][] = [
        [fold(`${doc.titleZh} ${doc.titleOriginal}`), 5],
        [fold(doc.tags.join(" ")), 3],
        [fold(doc.summaryZh), 1],
        [fold(doc.body ?? ""), 1],
      ];
      let score = 0;
      for (const term of terms) {
        const hit = fields.reduce((n, [text, w]) => n + (text.includes(term) ? w : 0), 0);
        if (!hit) return { doc, score: 0 };
        score += hit;
      }
      return { doc, score };
    })
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((r) => r.doc);
}
