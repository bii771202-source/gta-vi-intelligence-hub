import type { MetadataRoute } from "next";
import { getPublicEntries } from "@/lib/data";
import { getPublicGuides } from "@/lib/guides";
import { visibleCategories } from "@/lib/categories";

export const dynamic = "force-static";

const baseUrl =
  "https://bii771202-source.github.io/gta-vi-intelligence-hub";

export default function sitemap(): MetadataRoute.Sitemap {
  const staticPaths = [
    "",
    "/search",
    "/community",
    "/characters",
    "/vehicles",
    "/weapons",
    "/locations",
    "/map",
    "/credibility",
    "/sources",
    "/changelog",
    "/submit",
  ];

  const entries = getPublicEntries();
  const guides = getPublicGuides();

  const categoryPaths = visibleCategories([...entries, ...guides]).map(
    (category) => `/category/${category.slug}`,
  );

  const intelPaths = entries.map((entry) => `/intel/${entry.id}`);
  const guidePaths = guides.map((guide) => `/guides/${guide.slug}`);

  const paths = [
    ...new Set([
      ...staticPaths,
      ...categoryPaths,
      ...intelPaths,
      ...guidePaths,
    ]),
  ];

  return paths.map((path) => ({
    url: `${baseUrl}${path}/`,
    changeFrequency: "weekly",
    priority: path === "" ? 1 : 0.7,
  }));
}
