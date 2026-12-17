import type { Metadata } from "next";
import { GradeBadge } from "@/components/GradeBadge";
import { getPublicEntries } from "@/lib/data";
import { spatialDetails } from "@/lib/spatial";
import { VERIFICATION_LABEL } from "@/lib/types";

export const metadata: Metadata = {
  title: "地點資料",
  description: "GTA VI Leonida 與已知地點資料、關係和來源。",
};

export default function LocationsPage() {
  const locations = getPublicEntries();

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-3">
        <p className="text-sm text-signal">LOCATIONS</p>
        <h1 className="font-display text-4xl font-bold">地點資料</h1>
        <p className="text-sm text-muted">只列出具有地點或地圖資訊的情報；本站不使用未授權遊戲地圖，也不推測座標。</p>
      </header>
      <div className="grid gap-4 sm:grid-cols-2">
        {locations.map((location) => (
          <article key={location.id} className="space-y-4 border border-line bg-panel p-5">
            {spatialDetails(location).map((detail) => (
              <div key={detail.label} className="text-sm">
                <p><strong>{detail.label}：</strong>{detail.value}</p>
                {detail.sources.length > 0 && (
                  <ul className="mt-1 flex flex-wrap gap-x-3 text-xs">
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
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-xl font-bold">{location.titleZh}</h2>
                <p className="mt-1 text-sm text-muted">關聯標籤：{location.tags.join("、") || "未標示"}</p>
              </div>
              <GradeBadge grade={location.credibility} withLabel />
            </div>
            <p className="whitespace-pre-line text-sm leading-7">{location.summaryZh}</p>
            <p className="text-xs text-muted">
              查證狀態：{location.verificationStatus ? VERIFICATION_LABEL[location.verificationStatus] : "未設定"}
            </p>
            <ul className="space-y-2 border-t border-line pt-3 text-sm">
              {location.sources.map((source) => (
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
