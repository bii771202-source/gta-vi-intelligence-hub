import { CATEGORIES, type CategorySlug } from "./types.ts";

/** 只回傳有資料或攻略的分類；之後有內容會自動出現。 */
export function visibleCategories(items: readonly { category: string }[]) {
  return CATEGORIES.filter((c) => items.some((i) => i.category === c.slug));
}

export const isCategoryHidden = (href: string, visible: readonly CategorySlug[]) => {
  const slug = /^\/category\/([a-z-]+)\/$/.exec(href)?.[1];
  return slug !== undefined && !(visible as readonly string[]).includes(slug);
};
