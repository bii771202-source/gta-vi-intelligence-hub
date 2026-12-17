import Link from "next/link";
import { GradeBadge } from "./GradeBadge";
import { getPublishWarnings } from "@/lib/publish";
import { spatialDetails } from "@/lib/spatial";
import type { Entry } from "@/lib/types";

export function EntryList({ entries, empty }: { entries: Entry[]; empty?: string }) {
  if (!entries.length) {
    return (
      <p className="border border-dashed border-line p-6 text-muted">
        {empty ?? "這個分類還沒有收錄資料。"}{" "}
        <Link href="/submit/" className="text-signal underline">
          提交來源網址
        </Link>
      </p>
    );
  }
  return (
    <ul className="divide-y divide-line border-y border-line">
      {entries.map((e) => {
        const details = spatialDetails(e);
        return <li key={e.id}>
          <article className="py-4">
            <div className="flex gap-4">
              <GradeBadge grade={e.credibility} />
              <div className="min-w-0">
                <Link href={`/intel/${e.id}/`} className="font-bold hover:text-signal">{e.titleZh}</Link>
                <p className="line-clamp-2 text-sm text-muted">{e.summaryZh}</p>
              </div>
            </div>
            <div className="ml-11">
              {details.map((detail) => (
                <div key={detail.label} className="mt-1 text-xs text-muted">
                  <p>{detail.label}：{detail.value}</p>
                  {detail.sources.length > 0 && (
                    <ul className="flex flex-wrap gap-x-3">
                      {detail.sources.map((source) => (
                        <li key={source.sourceRef}>
                          <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="text-signal underline">
                            來源：{source.sourceName ?? source.titleOriginal}
                          </a>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              ))}
              {getPublishWarnings(e).length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {getPublishWarnings(e).map((warning) => (
                    <span key={warning} className="border border-flare px-2 py-1 text-xs text-flare">
                      {warning}
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-1 flex flex-wrap gap-x-4 text-xs text-muted">
                <span>
                  {e.sources[0]!.sourceName}
                  {e.sources.length > 1 && ` 等 ${e.sources.length} 個來源`}
                </span>
                {e.publishedAt && <time dateTime={e.publishedAt}>{e.publishedAt}</time>}
                {e.prelaunch && <span className="text-flare">上市前情報</span>}
              </div>
            </div>
          </article>
        </li>;
      })}
    </ul>
  );
}
