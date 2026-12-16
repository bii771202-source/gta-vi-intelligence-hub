import type { Metadata } from "next";
import { LocationProgress } from "@/components/LocationProgress";
import { getPublicEntries } from "@/lib/data";

export const metadata: Metadata = { title: "互動地圖" };

export default function MapPage() {
  const locations = getPublicEntries().filter((entry) => entry.category === "locations");

  return (
    <section className="max-w-4xl space-y-6">
      <header className="space-y-3">
        <h1 className="text-3xl font-bold">Leonida 地圖與地點進度</h1>
        <p className="max-w-2xl text-sm text-muted">
          底圖和座標尚未建置：本站不使用未授權的遊戲地圖，也不推測座標。你可以先在本機追蹤已收錄地點。
        </p>
      </header>
      <LocationProgress locations={locations.map(({ id, titleZh, summaryZh }) => ({ id, titleZh, summaryZh }))} />
    </section>
  );
}
