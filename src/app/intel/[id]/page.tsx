import { Marks } from "@/components/LocationProgress";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GradeBadge } from "@/components/GradeBadge";
import { getPublicEntries } from "@/lib/data";
import { getPublishWarnings } from "@/lib/publish";
import { guidesReferencing } from "@/lib/siteIndex";
import { spatialDetails } from "@/lib/spatial";
import { CATEGORIES, READ_LIMIT_LABEL, READ_STATUS_LABEL, RELATION_LABEL, VERIFICATION_LABEL } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };
const EMPTY_INTEL_ID = "__no_published_intel__";

export const dynamicParams = false;
export const generateStaticParams = () => {
  const entries = getPublicEntries();
  // Static export rejects an empty parameter set. Keep one non-content sentinel
  // so an empty publication set still builds; IntelPage resolves it to notFound.
  return entries.length > 0
    ? entries.map((e) => ({ id: e.id }))
    : [{ id: EMPTY_INTEL_ID }];
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (id === EMPTY_INTEL_ID) {
    return { title: "目前沒有可公開情報", description: "目前沒有具備有效地點或地圖資訊的情報。" };
  }
  const entry = getPublicEntries().find((e) => e.id === id);
  return { title: entry?.titleZh, description: entry?.summaryZh };
}

export default async function IntelPage({ params }: Props) {
  const { id } = await params;
  if (id === EMPTY_INTEL_ID) {
    return (
      <section className="max-w-3xl space-y-3">
        <h1 className="text-3xl font-bold">目前沒有可公開情報</h1>
        <p className="text-muted">目前尚無具備有效地點或地圖資訊的情報。</p>
      </section>
    );
  }
  const e = getPublicEntries().find((x) => x.id === id);
  if (!e) notFound();
  const category = CATEGORIES.find((c) => c.slug === e.category)!;
  const warnings = getPublishWarnings(e);
  const spatial = spatialDetails(e);

  const guides = guidesReferencing(e.id);

  const facts: [string, string][] = [
    ["資料 ID", e.id],
    ["原始語言", e.sources[0]!.language],
    ["發布日期", e.publishedAt ?? "來源未標示"],
    ["最後更新", e.updatedAt],
    ["上市前情報", e.prelaunch ? "是" : "否"],
    ["人工審核", e.human ? `已審核（${e.human.reviewedBy}，${e.human.reviewedAt}）` : "尚未審核"],
  ];

  return (
    <article className="max-w-3xl space-y-6">
      <Link href={`/category/${category.slug}/`} className="text-sm text-signal underline">{category.name}</Link>
      <h1 className="text-3xl font-bold">{e.titleZh}</h1>
      <Marks id={"/intel/"+e.id+"/"}/>
      <div className="border border-line bg-panel p-4">
        <GradeBadge grade={e.credibility} withLabel />
        {warnings.length > 0 && (
          <ul className="mt-3 flex flex-wrap gap-2" aria-label="內容警示">
            {warnings.map((warning) => (
              <li key={warning} className="border border-flare px-2 py-1 text-xs text-flare">
                {warning}
              </li>
            ))}
          </ul>
        )}
        {e.credibilityReason && <p className="mt-2 text-sm text-muted">{e.credibilityReason}</p>}
        <p className="mt-3 border-t border-line pt-3 text-sm">
          查證狀態：<strong>{e.verificationStatus ? VERIFICATION_LABEL[e.verificationStatus] : "未設定"}</strong>
          {!e.human && <span className="text-muted">（AI 比對來源的結果，非人工審核）</span>}
        </p>
        {e.sources.some((s) => s.readLimit) && (
          <p className="mt-1 text-sm text-flare">有來源僅讀到部分內容，詳見下方原始來源。</p>
        )}
      </div>
      {(e.category === "main-missions" ||
        e.category === "side-missions" ||
        e.category === "easter-eggs") && (
        <p className="text-sm text-muted">
          章節：<strong>{e.chapter || "未標示"}</strong>
        </p>
      )}
      <p className="whitespace-pre-line">{e.summaryZh}</p>
      {spatial.length > 0 && (
        <section aria-labelledby="spatial-info-heading" className="border border-line bg-panel p-4">
          <h2 id="spatial-info-heading" className="mb-3 text-xl font-bold">地點與地圖資訊</h2>
          <dl className="space-y-2 text-sm">
            {spatial.map((detail) => (
              <div key={detail.label}>
                <dt className="font-bold text-muted">{detail.label}</dt>
                <dd className="whitespace-pre-wrap break-words">{detail.value}</dd>
                {detail.sources.length > 0 && (
                  <dd className="mt-1 flex flex-wrap gap-x-3 text-xs">
                    {detail.sources.map((source) => (
                      <a key={source.sourceRef} href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="text-signal underline">
                        空間資訊來源：{source.sourceName ?? source.titleOriginal}
                      </a>
                    ))}
                  </dd>
                )}
              </div>
            ))}
          </dl>
        </section>
      )}
      {e.testRecords && e.testRecords.length > 0 && (
        <section aria-labelledby="test-records-heading">
          <h2 id="test-records-heading" className="mb-3 text-xl font-bold">實測紀錄</h2>
          <div className="space-y-4">
            {e.testRecords.map((record, index) => (
              <section key={`${record.platform}-${record.testedAt}-${index}`} className="border border-line bg-panel p-4">
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                  <dt className="text-muted">平台</dt><dd>{record.platform}</dd>
                  <dt className="text-muted">遊戲版本</dt><dd>{record.gameVersion}</dd>
                  <dt className="text-muted">測試日期</dt><dd>{record.testedAt}</dd>
                </dl>
                <h3 className="mt-3 text-sm font-bold">重現步驟</h3>
                <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm">
                  {record.steps.map((step, stepIndex) => <li key={stepIndex}>{step}</li>)}
                </ol>
              </section>
            ))}
          </div>
        </section>
      )}
      {e.verifiedClaims.length > 0 && (
        <section aria-labelledby="claims-heading">
          <h2 id="claims-heading" className="mb-3 text-xl font-bold">
            逐項主張查證
          </h2>
          <ol className="space-y-4">
            {e.id.startsWith("intake-guide-")&&e.sources.length>1&&<p>以下依來源與擷取日期並列各版本說法，差異尚待查證。</p>}
            {e.verifiedClaims.map((claim) => {
              const supportingSources = e.sources.filter(
                (source) =>
                  claim.sourceRefs.includes(source.sourceRef ?? ""),
              );
              const matchedRefs = new Set(
                supportingSources.map((source) => source.sourceRef),
              );
              const unmatchedRefs = claim.sourceRefs.filter(
                (sourceRef) => !matchedRefs.has(sourceRef),
              );

              return (
                <li
                  key={claim.id}
                  className="border border-line bg-panel p-4"
                >
                  <p className="whitespace-pre-line">{claim.text}</p>
                  <p className="mt-2 text-sm">
                    查證狀態：
                    <strong>
                      {VERIFICATION_LABEL[claim.verificationStatus]}
                    </strong>
                  </p>
                  {claim.verificationStatus === "partially_verified" && (
                    <p className="mt-2 text-sm text-flare">
                      此主張僅部分核實，請參考下方引用來源。
                    </p>
                  )}
                  {claim.verificationStatus === "unverified" && (
                    <p className="mt-2 text-sm text-flare">
                      此主張尚未獲得可靠證實，請勿視為已確認事實。
                    </p>
                  )}
                  <div className="mt-2 text-sm text-muted">
                    <span>引用來源：</span>
                    {supportingSources.length > 0 ? (
                      <ul className="mt-1 list-disc pl-5">
                        {supportingSources.map((source) => (
                          <li key={source.sourceRef}>
                            <a
                              href={source.url}
                              target="_blank"
                              rel="noopener noreferrer nofollow"
                              className="text-signal underline"
                            >
                              {source.titleOriginal}
                            </a> · {source.retrievedAt}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <span>沒有可匹配的來源</span>
                    )}
                    {unmatchedRefs.length > 0 && (
                      <p className="mt-1 text-flare">
                        找不到對應來源：{unmatchedRefs.join("、")}
                      </p>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {e.ai.steps && e.ai.steps.length > 0 && (
        <section>
          <h2 className="mb-3 text-xl font-bold">攻略步驟</h2>
          <ol className="list-decimal space-y-4 pl-6">
            {e.ai.steps.map((step, index) => {
              const supportingSources = e.sources.filter(
                (source) => step.sourceIds.includes(source.sourceRef ?? ""),
              );
              return (
                <li key={`${e.id}-step-${index}`} className="space-y-1">
                  <h3 className="font-bold">{step.title}</h3>
                  <p className="whitespace-pre-line">{step.description}</p>
                  <p className="text-xs text-muted">
                    步驟來源：
                    {supportingSources.map((source, sourceIndex) => (
                      <span key={source.sourceRef}>
                        {sourceIndex > 0 ? "、" : ""}
                        <a
                          href={source.url}
                          target="_blank"
                          rel="noopener noreferrer nofollow"
                          className="text-signal underline"
                        >
                          {source.titleOriginal}
                        </a>
                      </span>
                    ))}
                  </p>
                </li>
              );
            })}
          </ol>
        </section>
      )}
      {!e.human && <p className="text-sm text-muted">以上中文內容由 AI 依來源改寫，尚未經人工審核。請以原始來源為準。</p>}

      {guides.length > 0 && (
        <section>
          <h2 className="mb-2 text-xl font-bold">相關攻略</h2>
          {guides.map((g) => (
            <Link key={g.slug} href={`/guides/${g.slug}/`} className="mb-2 block border-l-4 border-signal bg-panel p-4">
              <span className="block font-bold">{g.title}</span>
              <span className="block text-sm text-muted">{g.summary}</span>
            </Link>
          ))}
        </section>
      )}

      <section>
        <h2 className="mb-2 text-xl font-bold">原始來源</h2>
        <ul className="space-y-3">
          {e.sources.map((s) => (
            <li key={s.url} className="border-l-2 border-line pl-3">
              <a href={s.url} rel="noopener noreferrer nofollow" target="_blank" lang={s.language} className="text-signal underline">
                {s.titleOriginal}
              </a>
              <span className="block text-sm text-muted">
                {s.relation && `${RELATION_LABEL[s.relation]}｜`}
                {s.sourceName}，查閱於 {s.retrievedAt}
                {"｜讀取狀態：" + (s.readStatus ? READ_STATUS_LABEL[s.readStatus] : "未記錄")}
                {s.platform ? `｜平台：${s.platform}` : ""}
                {s.creator ? `｜創作者：${s.creator}` : ""}
                {s.sourceRef ? `｜來源識別碼：${s.sourceRef}` : ""}
              </span>
              {s.readLimit && <span className="block text-sm text-flare">{READ_LIMIT_LABEL[s.readLimit]}</span>}
            </li>
          ))}
        </ul>
      </section>

      <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        {facts.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="break-all">{v}</dd>
          </div>
        ))}
      </dl>
      <ul className="flex flex-wrap gap-2" aria-label="標籤">
        {e.tags.map((t) => (
          <li key={t}>
            <Link href={`/search/?q=${encodeURIComponent(t)}`} className="border border-line px-2 py-1 text-sm">{t}</Link>
          </li>
        ))}
      </ul>
    </article>
  );
}
