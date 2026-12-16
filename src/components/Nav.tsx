"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { isCategoryHidden } from "@/lib/categories";
import type { CategorySlug } from "@/lib/types";

const LINKS = [
  ["/", "首頁"],
  ["/search/", "搜尋"],
  ["/community/", "社群情報"],
  ["/characters/", "角色資料"],
  ["/vehicles/", "車輛資料"],
  ["/weapons/", "武器資料"],
  ["/locations/", "地點資料"],
  ["/map/", "地圖"],
  ["/category/main-missions/", "任務"],
  ["/category/tips/", "技巧"],
  ["/category/money/", "金錢"],
  ["/category/vehicles/", "車輛"],
  ["/credibility/", "可信度"],
] as const;

export function Nav({ categories }: { categories: CategorySlug[] }) {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-10 border-b border-line bg-ink">
      <div className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-2 md:flex-row md:items-center md:gap-6">
        <Link href="/" className="font-display text-2xl font-bold">
          GTA VI Intelligence Hub
        </Link>
        <nav aria-label="主選單" className="-mx-2 flex flex-wrap md:ml-auto">
          {LINKS.filter(([href]) => !isCategoryHidden(href, categories)).map(([href, label]) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
              className="whitespace-nowrap border-b-2 border-transparent px-2 py-2 text-sm sm:px-3 text-muted hover:text-paper aria-[current=page]:border-signal aria-[current=page]:text-paper"
            >
              {label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
