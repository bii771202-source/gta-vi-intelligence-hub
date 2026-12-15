import { getEntries } from "../src/lib/data.ts";
import { readGuides, selectPublicGuides } from "../src/lib/guides.ts";
import { normalizeUrl, titleSimilarity } from "../src/lib/dedupe.ts";

const entries = getEntries();

const guides = readGuides();
const published = selectPublicGuides(guides, entries);
const isolated = guides.filter((g) => !published.some((p) => p.slug === g.slug));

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
console.log(`攻略：自動公開 ${published.length} 篇，自動隔離 ${isolated.length} 篇。`);
for (const g of isolated) {
  const reason = g.refs.length === 0
    ? "沒有引用情報"
    : `引用情報不存在或未達發布條件：${g.refs.join(", ")}`;
  console.warn(`自動隔離：content/guides/${g.slug}.md（${reason}）`);
}
console.log("情報與攻略驗證通過。");
