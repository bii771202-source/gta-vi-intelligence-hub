import type { Metadata } from "next";
import { EntryList } from "@/components/EntryList";
import { getPublicEntries } from "@/lib/data";

export const metadata: Metadata = { title: "互動地圖" };

export default function MapPage() {
  return (
    <>
      <h1 className="text-3xl font-bold">Leonida 互動地圖</h1>
      <p className="mb-6 max-w-2xl text-muted">
        地圖尚未建置。本站不使用未授權的遊戲地圖圖片，下一階段會以自製底圖加上座標標記。目前先列出已收錄的地點。
      </p>
      <EntryList entries={getPublicEntries().filter((e) => e.category === "locations")} />
    </>
  );
}
