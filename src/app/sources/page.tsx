import type { Metadata } from "next";
import { getPublicEntries, getSources } from "@/lib/data";

export const metadata: Metadata = { title: "來源清單" };

const KIND = { official: "官方", media: "媒體", community: "社群", wiki: "百科" } as const;

export default function SourcesPage() {
  const entries = getPublicEntries();
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold">來源清單</h1>
      <p id="submitted-image" className="mb-4 text-muted">讀者投稿的圖片由本站在本機辨識文字。投稿來源連結指向這段說明，原圖與私人收件紀錄不公開。</p>
      <ul className="max-w-3xl divide-y divide-line border-y border-line">
        {getSources()
          .filter((s) => entries.some((e) => e.sources.some((x) => x.sourceId === s.id)))
          .map((s) => (
          <li key={s.id} className="flex flex-wrap items-baseline gap-x-4 py-3">
            <a href={s.homepage} target="_blank" rel="noopener noreferrer" className="font-bold underline">{s.name}</a>
            <span className="text-sm text-muted">{KIND[s.kind]}</span>
            <span className="ml-auto text-sm text-muted">
              引用 {entries.filter((e) => e.sources.some((x) => x.sourceId === s.id)).length} 筆
            </span>
          </li>
        ))}
      </ul>
    </>
  );
}
