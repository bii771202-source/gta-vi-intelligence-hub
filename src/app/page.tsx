import Link from "next/link";
import { EntryList } from "@/components/EntryList";
import { GradeBadge } from "@/components/GradeBadge";
import { ResultList } from "@/components/ResultList";
import { SearchForm } from "@/components/SearchForm";
import { visibleCategories } from "@/lib/categories";
import { getPublicEntries } from "@/lib/data";
import { getPublicGuides } from "@/lib/guides";
import { GRADE_INFO } from "@/lib/grades";
import { getSiteDocs, latestUpdates } from "@/lib/siteIndex";
import { PUBLISHED_GRADES } from "@/lib/types";

export default function Home() {
  const entries = getPublicEntries();
  const featured = entries.filter((e) => e.featured);
  const guides = getPublicGuides();
  const latest = latestUpdates(getSiteDocs(), 5);
  const heading = "mb-3 text-xl font-bold";

  return (
    <div className="space-y-12">
      <section className="space-y-5 pt-4">
        <h1 className="font-display text-6xl font-bold leading-none sm:text-8xl">
          GTA VI
          <span className="mt-2 block text-3xl sm:text-5xl">Intelligence Hub</span>
        </h1>
        <p className="max-w-xl text-muted">Leonida 的攻略、彩蛋與實用技巧，每一筆都附來源，並標明有多可信。</p>
        <SearchForm />
        {latest[0] && (
          <p className="text-sm text-muted">
            資料更新日期：<time dateTime={latest[0].updatedAt}>{latest[0].updatedAt}</time>
          </p>
        )}
      </section>

      <section aria-labelledby="grades">
        <h2 id="grades" className="sr-only">情報可信度標示</h2>
        <ul className="grid grid-cols-2 gap-px border border-line bg-line sm:grid-cols-4 lg:grid-cols-4">
          {PUBLISHED_GRADES.map((g) => (
            <li key={g} className="flex items-center gap-3 bg-ink p-3">
              <GradeBadge grade={g} />
              <span className="text-sm" aria-hidden="true">{GRADE_INFO[g].label}</span>
            </li>
          ))}
        </ul>
        <Link href="/credibility/" className="mt-2 inline-block text-sm text-muted underline">分級標準</Link>
      </section>

      <section>
        <h2 className={heading}>精選攻略</h2>
        {guides.map((g) => (
          <Link key={g.slug} href={`/guides/${g.slug}/`} className="mb-4 block border-l-4 border-signal bg-panel p-4">
            <span className="block font-bold">{g.title}</span>
            <span className="block text-sm text-muted">{g.summary}</span>
          </Link>
        ))}
        <EntryList entries={featured} />
        <p className="mt-2 text-xs text-muted">由編輯挑選。</p>
      </section>

      <section>
        <h2 className={heading}>最新更新</h2>
        <ResultList docs={latest} compact />
        <Link href="/search/" className="mt-2 inline-block text-sm text-muted underline">瀏覽全部內容</Link>
      </section>

      <section>
        <h2 className={heading}>分類入口</h2>
        <ul className="grid gap-x-8 sm:grid-cols-2 lg:grid-cols-3">
          {visibleCategories([...entries, ...guides]).map((c) => (
            <li key={c.slug} className="border-t border-line">
              <Link href={`/category/${c.slug}/`} className="group flex items-baseline gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-bold group-hover:text-signal">{c.name}</span>
                  <span className="block text-sm text-muted">{c.desc}</span>
                </span>
                <span className="font-display text-3xl text-muted">
                  {entries.filter((e) => e.category === c.slug).length}
                  <span className="sr-only"> 筆</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section>
        <Link
          href="/map/"
          className="block border border-line p-8 hover:border-signal sm:p-12"
          style={{
            backgroundImage:
              "linear-gradient(var(--color-line) 1px, transparent 1px), linear-gradient(90deg, var(--color-line) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
          }}
        >
          <span className="inline-block bg-ink p-3">
            <span className="block text-2xl font-bold">Leonida 互動地圖</span>
            <span className="block text-sm text-muted">建置中。目前可先瀏覽地點百科。</span>
          </span>
        </Link>
      </section>
    </div>
  );
}
