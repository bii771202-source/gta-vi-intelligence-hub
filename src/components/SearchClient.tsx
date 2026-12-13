"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { ResultList } from "./ResultList";
import { visibleCategories } from "@/lib/categories";
import { GRADE_INFO } from "@/lib/grades";
import { searchDocs, type SiteDoc } from "@/lib/search";
import { PUBLISHED_GRADES } from "@/lib/types";

export function SearchClient({ docs }: { docs: SiteDoc[] }) {
  const params = useSearchParams();
  const urlQuery = params.get("q") ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [category, setCategory] = useState("");
  const [grade, setGrade] = useState("");
  const query = typed ?? urlQuery;

  const results = searchDocs(docs, query).filter(
    (d) => (!category || d.category === category) && (!grade || d.grade === grade),
  );
  const field = "border border-line bg-panel px-3 py-2";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <input
          type="search"
          aria-label="關鍵字"
          placeholder="輸入關鍵字"
          value={query}
          onChange={(e) => setTyped(e.target.value)}
          className={`${field} min-w-0 flex-1 basis-60`}
        />
        <select aria-label="分類" value={category} onChange={(e) => setCategory(e.target.value)} className={field}>
          <option value="">全部分類</option>
          {visibleCategories(docs).map((c) => (
            <option key={c.slug} value={c.slug}>{c.name}</option>
          ))}
        </select>
        <select aria-label="可信度" value={grade} onChange={(e) => setGrade(e.target.value)} className={field}>
          <option value="">全部可信度</option>
          {PUBLISHED_GRADES.map((g) => (
            <option key={g} value={g}>{g}：{GRADE_INFO[g].label}</option>
          ))}
        </select>
      </div>
      <p role="status" className="text-sm text-muted">
        找到 {results.length} 筆{grade && "（攻略沒有單一可信度，篩選可信度時不列出）"}
      </p>
      {results.length === 0 ? (
        <p className="border border-dashed border-line p-6 text-muted">
          沒有符合的資料。試試較短的關鍵字或英文名稱，或清除篩選條件。
        </p>
      ) : (
        <ResultList docs={results} />
      )}
    </div>
  );
}
