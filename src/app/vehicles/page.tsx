import type { Metadata } from "next";
import { GradeBadge } from "@/components/GradeBadge";
import { getPublicEntries } from "@/lib/data";
import { VERIFICATION_LABEL } from "@/lib/types";

export const metadata: Metadata = {
  title: "車輛資料",
  description: "GTA VI 車輛資訊、取得線索與原始來源。",
};

export default function VehiclesPage() {
  const vehicles = getPublicEntries().filter((entry) => entry.category === "vehicles");

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-3">
        <p className="text-sm text-signal">VEHICLES</p>
        <h1 className="font-display text-4xl font-bold">車輛資料</h1>
        <p className="text-sm text-muted">
          取得資訊依已列出的來源整理；未有來源支持的車輛規格不列入。
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2">
        {vehicles.map((vehicle) => (
          <article key={vehicle.id} className="space-y-4 border border-line bg-panel p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-2xl font-bold">{vehicle.titleZh}</h2>
                <p className="mt-1 text-sm text-muted">
                  分類：{vehicle.tags.join("、") || "未標示"}
                </p>
              </div>
              <GradeBadge grade={vehicle.credibility} withLabel />
            </div>
            <p className="whitespace-pre-line text-sm leading-7">{vehicle.summaryZh}</p>
            <p className="text-xs text-muted">
              查證狀態：{vehicle.verificationStatus
                ? VERIFICATION_LABEL[vehicle.verificationStatus]
                : "未設定"}
            </p>
            <div className="border-t border-line pt-3">
              <h3 className="text-xs text-muted">原始來源</h3>
              <ul className="mt-2 space-y-2 text-sm">
                {vehicle.sources.map((source) => (
                  <li key={source.url}>
                    <a
                      href={source.url}
                      target="_blank"
                      rel="noopener noreferrer nofollow"
                      className="text-signal underline"
                    >
                      {source.titleOriginal}
                    </a>
                    <span className="block text-xs text-muted">
                      {source.sourceName}・查閱於 {source.retrievedAt}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
