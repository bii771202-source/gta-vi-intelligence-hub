import {visibleCategories} from "@/lib/categories";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EntryList } from "@/components/EntryList";
import { getPublicEntries } from "@/lib/data";
import { getPublicGuides } from "@/lib/guides";
import { CATEGORIES } from "@/lib/types";

type Props = { params: Promise<{ slug: string }> };

export const dynamicParams = false;
// Static export requires at least one generated path even when no category
// currently has publishable entries. Empty categories stay unlinked and out of sitemap.
export const generateStaticParams = () => {
  const rows=visibleCategories([...getPublicEntries(),...getPublicGuides()]);
  return rows.length?rows.map(({slug})=>({slug})):[{slug:"_none"}];
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  return { title: CATEGORIES.find((c) => c.slug === slug)?.name };
}

export default async function CategoryPage({ params }: Props) {
  const { slug } = await params;
  const category = CATEGORIES.find((c) => c.slug === slug);
  if (!category) notFound();

  const entries = getPublicEntries().filter((e) => e.category === slug);
  const guides = getPublicGuides().filter((g) => g.category === slug);

  return (
    <>
      <h1 className="text-3xl font-bold">{category.name}</h1>
      <p className="mb-6 text-muted">{category.desc}</p>
      {guides.map((g) => (
        <Link key={g.slug} href={`/guides/${g.slug}/`} className="mb-4 block border-l-4 border-signal bg-panel p-4">
          <span className="block font-bold">{g.title}</span>
          <span className="block text-sm text-muted">{g.summary}</span>
        </Link>
      ))}
      <EntryList entries={entries} />
    </>
  );
}
