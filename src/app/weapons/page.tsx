import type { Metadata } from "next";
import { GradeBadge } from "@/components/GradeBadge";
import { getPublicEntries } from "@/lib/data";
import { VERIFICATION_LABEL } from "@/lib/types";

export const metadata: Metadata = {
  title: "武器與裝備",
  description: "GTA VI 武器與裝備資料、取得線索及來源。",
};

export default function WeaponsPage() {
  const weapons = getPublicEntries().filter((entry) => entry.category === "weapons");

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-3">
        <p className="text-sm text-signal">WEAPONS & EQUIPMENT</p>
        <h1 className="font-display text-4xl font-bold">武器與裝備</h1>
        <p className="text-sm text-muted">只列出來源有支持的內容；玩家建議不代表本站實測。</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        {weapons.map((weapon) => (
          <article key={weapon.id} className="space-y-4 border border-line bg-panel p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">{weapon.titleZh}</h2>
                <p className="mt-1 text-sm text-muted">{weapon.tags.join("、")}</p>
              </div>
              <GradeBadge grade={weapon.credibility} withLabel />
            </div>
            <p className="whitespace-pre-line text-sm leading-7">{weapon.summaryZh}</p>
            <p className="text-xs text-muted">
              查證狀態：{weapon.verificationStatus ? VERIFICATION_LABEL[weapon.verificationStatus] : "未設定"}
            </p>
            <ul className="space-y-2 border-t border-line pt-3 text-sm">
              {weapon.sources.map((source) => (
                <li key={source.url}>
                  <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="text-signal underline">
                    {source.titleOriginal}
                  </a>
                  <span className="block text-xs text-muted">{source.sourceName}・查閱於 {source.retrievedAt}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
