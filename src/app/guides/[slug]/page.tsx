import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { marked } from "marked";
import { EntryList } from "@/components/EntryList";
import { getEntries, getGuides } from "@/lib/data";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
export const generateStaticParams = () => getGuides().map((g) => ({ slug: g.slug }));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: getGuides().find((g) => g.slug === slug)?.title };
}

export default async function GuidePage({ params }: Props) {
  const { slug } = await params;
  const guide = getGuides().find((g) => g.slug === slug);
  if (!guide) notFound();
  const refs = getEntries().filter((e) => guide.refs.includes(e.id));

  return (
    <article className="max-w-3xl">
      <h1 className="text-3xl font-bold">{guide.title}</h1>
      <p className="mt-2 text-muted">{guide.summary}更新於 {guide.updatedAt}。</p>
      {/* content/ 只收 repo 維護者審過的 Markdown，不可放入未檢查的外部 HTML。 */}
      <div className="prose-guide" dangerouslySetInnerHTML={{ __html: marked.parse(guide.body, { async: false }) }} />
      <h2 className="mb-3 mt-10 text-xl font-bold">引用的情報</h2>
      <EntryList entries={refs} />
      <Link href={`/category/${guide.category}/`} className="mt-4 inline-block text-signal underline">更多同類內容</Link>
    </article>
  );
}
