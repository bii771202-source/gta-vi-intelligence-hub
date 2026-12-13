import { getEntries } from "../src/lib/data.ts";
import { guideHash, readGuides, selectPublicGuides } from "../src/lib/guides.ts";
import { normalizeUrl, titleSimilarity } from "../src/lib/dedupe.ts";

const entries = getEntries();

const guides = readGuides();
const approved = selectPublicGuides(guides, entries);
const drafts = guides.filter((g) => !approved.some((a) => a.slug === g.slug));

// 同一網址可支撐多筆情報（例如一篇指南含多個技巧），所以只警告「同分類且標題相近」的組合。
let warnings = 0;
for (let i = 0; i < entries.length; i++) {
  for (let j = i + 1; j < entries.length; j++) {
    const a = entries[i]!;
    const b = entries[j]!;
    const sameUrl = a.sources.some(
      (x) => !x.relation && b.sources.some((y) => !y.relation && normalizeUrl(x.url) === normalizeUrl(y.url)),
    );
    if (a.category === b.category && sameUrl && titleSimilarity(a.titleZh, b.titleZh) > 0.6) {
      console.warn(`可能重複：${a.id} <-> ${b.id}`);
      warnings++;
    }
  }
}
console.log(`情報驗證通過：${entries.length} 筆，重複警告 ${warnings} 件。`);
console.log(`攻略：已核准 ${approved.length} 篇，未核准草稿 ${drafts.length} 篇。`);
for (const g of drafts) {
  console.warn(`警告：草稿不公開 content/guides/${g.slug}.md（目前內容 hash：${guideHash(g)}）`);
}
console.log(drafts.length ? `驗證完成，但有 ${drafts.length} 篇攻略尚未核准。` : "情報與攻略驗證通過。");
