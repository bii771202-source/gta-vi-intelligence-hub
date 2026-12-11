import { getEntries, getGuides } from "../src/lib/data.ts";
import { normalizeUrl, titleSimilarity } from "../src/lib/dedupe.ts";

const entries = getEntries();
const ids = new Set(entries.map((e) => e.id));

for (const guide of getGuides()) {
  const missing = guide.refs.filter((r) => !ids.has(r));
  if (missing.length) throw new Error(`content/guides/${guide.slug}.md 引用了不存在的 ID：${missing.join(", ")}`);
}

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
console.log(`資料驗證通過：${entries.length} 筆，重複警告 ${warnings} 件。`);
