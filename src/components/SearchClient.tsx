"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { GradeBadge } from "./GradeBadge";
import { visibleCategories } from "@/lib/categories";
import { GRADE_INFO } from "@/lib/grades";
import { searchDocs, type SearchDoc } from "@/lib/search";
import { PUBLISHED_GRADES } from "@/lib/types";

export function SearchClient({ docs }: { docs: SearchDoc[] }) {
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
      <p role="status" className="text-sm text-muted">找到 {results.length} 筆</p>
      {results.length === 0 ? (
        <p className="border border-dashed border-line p-6 text-muted">
          沒有符合的資料。試試較短的關鍵字或英文名稱，或清除篩選條件。
        </p>
      ) : (
        <ul className="divide-y divide-line border-y border-line">
          {results.map((d) => (
            <li key={d.id}>
              <Link href={`/intel/${d.id}/`} className="group flex gap-4 py-4 hover:bg-panel">
                <GradeBadge grade={d.grade} />
                <span className="min-w-0">
                  <span className="block font-bold group-hover:text-signal">{d.titleZh}</span>
                  <span className="block text-sm text-muted">{d.summaryZh}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
