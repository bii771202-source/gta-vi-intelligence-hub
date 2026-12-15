import type { MetadataRoute } from "next";

export const dynamic = "force-static";

const baseUrl = "https://bii771202-source.github.io/gta-vi-intelligence-hub";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
