import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchClient } from "@/components/SearchClient";
import { getEntries, toSearchDocs } from "@/lib/data";

export const metadata: Metadata = { title: "全站搜尋" };

export default function SearchPage() {
  const docs = toSearchDocs(getEntries());
  return (
    <>
      <h1 className="mb-4 text-3xl font-bold">全站搜尋</h1>
      <Suspense fallback={<p className="text-muted">正在載入搜尋…</p>}>
        <SearchClient docs={docs} />
      </Suspense>
    </>
  );
}
