import { spatialInfoValues } from "@/lib/spatial";
import {place} from "@/lib/places";
import {label} from "@/lib/library";
import type { Metadata } from "next";
import { LocationProgress } from "@/components/LocationProgress";
import { getPublicEntries } from "@/lib/data";

export const metadata: Metadata = { title: "互動地圖" };

export default function MapPage() {
  const locations = getPublicEntries();

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold">雷歐奈達州｜地點關聯圖</h1>
        <p className="max-w-2xl text-sm text-muted">
          點選地名，查看與它相關的情報。各節點依情報關聯排列，沒有標示實際座標。
        </p>
      </header>
      <LocationProgress locations={locations.map(e => ({ id:e.id, titleZh:e.titleZh, summaryZh:e.summaryZh,category:label(e.category),
        places:[...spatialInfoValues(e.locations),...spatialInfoValues(e.mapInfo)].map(v=>place(v)?.zh??e.locationTranslations?.find(t=>t.spatialValue===v)?.traditionalChinese??v) }))} />
    </section>
  );
}
