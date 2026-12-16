import type { Metadata } from "next";
import { getCommunityRecords } from "@/lib/community";

export const metadata: Metadata = {
  title: "社群情報",
  description: "GTA VI 玩家社群分享彙整；Muse.ai 生成摘要，內容未經本站獨立核實。",
};

export default function CommunityPage() {
  const records = getCommunityRecords();

  return (
    <section className="space-y-6">
      <header className="space-y-3">
        <p className="text-sm text-signal">COMMUNITY INTELLIGENCE</p>
        <h1 className="font-display text-4xl font-bold">社群情報</h1>
        <p className="text-sm text-muted">
          共收錄 {records.length} 筆社群分享。以下摘要由 Muse.ai 整理，並非本站查證結果；
          請以原始貼文及遊戲實測為準。社群內容不納入正式情報可信度分級。
        </p>
      </header>

      <div className="divide-y divide-line border-y border-line">
        {records.length === 0 ? (
          <p className="py-6 text-sm text-muted">
            目前沒有通過審核的社群分享。尚在隔離區的資料不會公開。
          </p>
        ) : records.map((item) => (
          <article id={item.recordId} key={item.recordId} className="scroll-mt-28 space-y-3 py-5">
            <div className="flex flex-wrap gap-2 text-xs text-muted">
              <span className="border border-flare px-2 py-1 text-flare">未核實</span>
              <span>{item.platform}</span>
              {item.categories.map((category) => <span key={category}>{category}</span>)}
            </div>
            <h2 className="font-bold">
              {item.displayTitleZh || "社群分享（Muse.ai 生成描述，非原始標題）"}
            </h2>
            {item.titleKind === "description" && (
              <p className="text-xs text-muted">原始標題欄為內容描述，並非貼文原始標題。</p>
            )}
            <p className="whitespace-pre-line text-sm leading-7">{item.summaryDisplay}</p>
            <div className="flex flex-wrap gap-3 text-xs text-muted">
              <span>作者：{item.author ?? "未提供"}</span>
              <span>原始日期：{item.created ?? "未提供"}</span>
              <span>編號：{item.recordId}</span>
              {item.sourceUrl && (
                <a href={item.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-signal underline">
                  查看原始貼文
                </a>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
