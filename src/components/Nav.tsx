"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CategorySlug } from "@/lib/types";

export function Nav({categories}:{categories:CategorySlug[]}) {
  const path=usePathname();
  const root=(process.env.NEXT_PUBLIC_BASE_PATH??"")+"/";
  return <header className="sticky top-0 z-10 border-b border-line bg-ink/95 backdrop-blur">
    <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-2 lg:flex-row lg:items-center lg:justify-between">
      <Link href="/" className="font-display text-2xl font-bold"><span className="text-signal">GTA VI</span> Intelligence Hub</Link>
      <div className="flex items-center"><nav aria-label="主選單" className="navrail min-w-0">
        <a href={root}>首頁</a><a href={root+"#story"}>章節攻略</a>
        <Link href="/map/" aria-current={path==="/map/"?"page":undefined}>地圖</Link>
        <a href={root+"#progress"}>我的進度</a><a href={root+"#atlas"}>圖鑑</a>
        <a href={root+"#style"}>穿搭助手</a><a href={root+"#updates"}>近期更新</a>
        <Link href="/search/">搜尋</Link>
        </nav><details className="extra"><summary>更多</summary><div>
          <Link href="/community/">社群情報</Link><Link href="/locations/">地點資料</Link>
          {categories.includes("vehicles")&&<Link href="/vehicles/">載具資料</Link>}
          {categories.includes("weapons")&&<Link href="/weapons/">武器資料</Link>}
          {categories.includes("characters")&&<Link href="/characters/">角色資料</Link>}
          <Link href="/credibility/">可信度制度</Link><Link href="/submit/">提供情報</Link>
        </div></details>
      </div>
    </div>
  </header>
}
