import { Marks } from "@/components/LocationProgress";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EntryList } from "@/components/EntryList";
import { Markdown } from "@/components/Markdown";
import { getPublicEntries } from "@/lib/data";
import { getPublicGuides } from "@/lib/guides";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
// 靜態輸出不接受空的路由清單；沒有核准攻略時產生一個只會顯示 404 的佔位頁。
export const generateStaticParams = () => {
  const slugs = getPublicGuides().map((g) => ({ slug: g.slug }));
  return slugs.length ? slugs : [{ slug: "_none" }];
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: getPublicGuides().find((g) => g.slug === slug)?.title };
}

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const guide = getPublicGuides().find((g) => g.slug === slug);
  if (!guide) notFound();
  const refs = getPublicEntries().filter((e) => guide.refs.includes(e.id));

  return (
    <article className="max-w-3xl">
      <h1 className="text-3xl font-bold">{guide.title}</h1>
      <Marks id={"/guides/"+guide.slug+"/"}/>
      <p className="mt-2 text-muted">{guide.summary}更新於 {guide.updatedAt}。</p>
      <div className="prose-guide">
        <Markdown source={guide.body} />
      </div>
      <h2 className="mb-3 mt-10 text-xl font-bold">引用的情報</h2>
      <EntryList entries={refs} />
      <Link href={`/category/${guide.category}/`} className="mt-4 inline-block text-signal underline">更多同類內容</Link>
    </article>
  );
}
