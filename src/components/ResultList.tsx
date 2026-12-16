import Link from "next/link";
import { GradeBadge } from "./GradeBadge";
import type { SiteDoc } from "@/lib/search";
import { CATEGORIES } from "@/lib/types";

export function ResultList({ docs, compact = false }: { docs: SiteDoc[]; compact?: boolean }) {
  return (
    <ul className="divide-y divide-line border-y border-line">
      {docs.map((d) => (
        <li key={d.href}>
          <Link href={d.href} className="group flex gap-3 py-4 hover:bg-panel sm:gap-4">
            {d.grade ? (
              <GradeBadge grade={d.grade} />
            ) : (
              <span className="grid size-7 shrink-0 place-items-center bg-line text-xs" aria-hidden="true">{d.type === "community" ? "社" : "攻"}</span>
            )}
            <span className="min-w-0">
              <span className="block font-bold group-hover:text-signal">{d.titleZh}</span>
              {!compact && <span className="line-clamp-3 text-sm text-muted">{d.summaryZh}</span>}
              {d.type === "intel" && !!d.warnings?.length && (
                <span className="mt-2 flex flex-wrap gap-2">
                  {d.warnings.map((warning) => (
                    <span key={warning} className="border border-flare px-2 py-1 text-xs text-flare">
                      {warning}
                    </span>
                  ))}
                </span>
              )}
              <span className="mt-1 flex flex-wrap gap-x-3 text-xs text-muted">
                <span className="text-paper">{d.type === "guide" ? "攻略" : d.type === "community" ? "社群情報" : "情報"}</span>
                <span>{CATEGORIES.find((c) => c.slug === d.category)?.name ?? d.category}</span>
                <span>{d.type === "community" ? "未核實・Muse.ai 社群摘要" : d.type === "intel" ? `查證：${d.verification}` : d.verification}</span>
                <span>
                  {d.dateLabel ?? <>更新 <time dateTime={d.updatedAt}>{d.updatedAt}</time></>}
                </span>
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
