import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "@fontsource/barlow-condensed/700.css";
import "./globals.css";
import { Nav } from "@/components/Nav";
import { visibleCategories } from "@/lib/categories";
import { getPublicEntries } from "@/lib/data";
import { getPublicGuides } from "@/lib/guides";

export const metadata: Metadata = {
  metadataBase: new URL("https://bii771202-source.github.io/gta-vi-intelligence-hub"),
  title: { default: "GTA VI Intelligence Hub｜GTA 6 中文攻略與彩蛋資料庫", template: "%s｜GTA VI Intelligence Hub" },
  description: "附來源與可信度分級的 GTA VI 繁體中文攻略、彩蛋與實用技巧資料庫（非官方玩家網站）。",
  openGraph: {
    title: "GTA VI Intelligence Hub｜GTA 6 中文攻略與彩蛋資料庫",
    description: "附來源與可信度分級的 GTA VI 繁體中文攻略、彩蛋與實用技巧資料庫（非官方玩家網站）。",
    type: "website",
    images: [{
      url: "opengraph-image.png",
      width: 1200,
      height: 630,
      alt: "GTA VI Intelligence Hub — guides, secrets, and gameplay reference",
    }],
  },
  twitter: { card: "summary_large_image", images: ["opengraph-image.png"] },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body className="font-sans antialiased">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-20 focus:bg-signal focus:p-2 focus:text-ink">
          跳到主要內容
        </a>
        <Nav categories={visibleCategories([...getPublicEntries(), ...getPublicGuides()]).map((c) => c.slug)} />
        <main id="main" className="mx-auto max-w-6xl px-4 py-8">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto max-w-6xl space-y-2 px-4 py-6 text-sm text-muted">
            <p className="flex flex-wrap gap-4">
              <Link href="/credibility/" className="underline">可信度制度</Link>
              <Link href="/sources/" className="underline">來源清單</Link>
              <Link href="/changelog/" className="underline">更新紀錄</Link>
              <Link href="/submit/" className="underline">提交情報</Link>
            </p>
            <p>
              本站為非官方玩家網站，與 Rockstar Games、Take-Two Interactive 無任何關係。Grand Theft Auto 及相關名稱為其權利人所有。
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
