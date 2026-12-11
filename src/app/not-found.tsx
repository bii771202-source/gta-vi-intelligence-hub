import Link from "next/link";

export default function NotFound() {
  return (
    <>
      <h1 className="text-3xl font-bold">找不到這一頁</h1>
      <p className="mt-2">
        資料可能已改名或移除。<Link href="/search/" className="text-signal underline">用搜尋找找看</Link>
      </p>
    </>
  );
}
