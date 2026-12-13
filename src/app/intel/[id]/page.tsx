import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { GradeBadge } from "@/components/GradeBadge";
import { getEntries } from "@/lib/data";
import { guidesReferencing } from "@/lib/siteIndex";
import { CATEGORIES, READ_LIMIT_LABEL, RELATION_LABEL, VERIFICATION_LABEL } from "@/lib/types";

type Props = { params: Promise<{ id: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => getEntries().map((e) => ({ id: e.id }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  const entry = getEntries().find((e) => e.id === id);
  return { title: entry?.titleZh, description: entry?.summaryZh };
}

export default async function IntelPage({ params }: Props) {
  const { id } = await params;
  const e = getEntries().find((x) => x.id === id);
  if (!e) notFound();
  const category = CATEGORIES.find((c) => c.slug === e.category)!;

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
      <div className="border border-line bg-panel p-4">
        <GradeBadge grade={e.credibility} withLabel />
        <p className="mt-2 text-sm text-muted">{e.credibilityReason}</p>
        <p className="mt-3 border-t border-line pt-3 text-sm">
          查證狀態：<strong>{e.verificationStatus ? VERIFICATION_LABEL[e.verificationStatus] : "未設定"}</strong>
          {!e.human && <span className="text-muted">（AI 比對來源的結果，非人工審核）</span>}
        </p>
        {e.sources.some((s) => s.readLimit) && (
          <p className="mt-1 text-sm text-flare">有來源僅讀到部分內容，詳見下方原始來源。</p>
        )}
      </div>
      <p className="whitespace-pre-line">{e.summaryZh}</p>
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
