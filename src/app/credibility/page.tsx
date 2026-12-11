import type { Metadata } from "next";
import { GradeBadge } from "@/components/GradeBadge";
import { GRADE_INFO } from "@/lib/grades";
import { PUBLISHED_GRADES } from "@/lib/types";

export const metadata: Metadata = { title: "情報可信度制度" };

export default function CredibilityPage() {
  return (
    <>
      <h1 className="mb-2 text-3xl font-bold">情報可信度制度</h1>
      <p className="mb-6 max-w-2xl text-muted">
        等級描述的是證據強度。本站只收錄以下等級。AI 改寫或翻譯不會提高等級，AI 的推測也不會列為官方事實。
      </p>
      <dl className="max-w-3xl divide-y divide-line border-y border-line">
        {PUBLISHED_GRADES.map((g) => (
          <div key={g} className="py-4">
            <dt><GradeBadge grade={g} withLabel /></dt>
            <dd className="mt-2">{GRADE_INFO[g].rule}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
