import fs from "node:fs";
import path from "node:path";
import type { CategorySlug } from "./types.ts";
import type { SiteDoc } from "./search.ts";

export interface CommunityRecord {
  recordId: string;
  platform: string;
  sourceUrl: string;
  author: string | null;
  created: string | null;
  titleOriginal: string;
  titleKind: string;
  displayTitleZh: string;
  summaryDisplay: string;
  categories: string[];
}

type Report = {
  generatedAt: string;
  social: (CommunityRecord & { disposition: string })[];
};

function readReport(): Report {
  const reportPath = path.join(process.cwd(), "data/muse/conversion-report-v2.json");
  if (!fs.existsSync(reportPath)) return { generatedAt: "", social: [] };
  return JSON.parse(fs.readFileSync(reportPath, "utf8")) as Report;
}

const categoryMap: Record<string, CategorySlug> = {
  "隱藏彩蛋": "easter-eggs",
  "金錢與技巧": "money",
  "主線任務": "main-missions",
  "收藏品": "collectibles",
  "支線任務": "side-missions",
  "其他攻略": "tips",
};

export function cleanSourceUrl(value: string): string {
  const markdown = value.match(/^\[[^\]]+\]\((https?:\/\/[^)]+)\)$/);
  const candidate = markdown ? markdown[1] : value;
  try {
    const url = new URL(candidate);
    return url.protocol === "https:" ? url.toString() : "";
  } catch {
    return "";
  }
}

export function getCommunityRecords(): CommunityRecord[] {
  const data = readReport();
  return data.social.filter((item) => item.disposition === "approved").map((item) => ({
    ...item,
    sourceUrl: cleanSourceUrl(item.sourceUrl),
    author: item.author || null,
    created: item.created || null,
    displayTitleZh: item.displayTitleZh || "",
  }));
}

export function getCommunityDocs(): SiteDoc[] {
  const data = readReport();
  return getCommunityRecords().map((item) => ({
    type: "community",
    id: item.recordId,
    href: `/community/#${item.recordId}`,
    titleZh: item.displayTitleZh || "社群分享（Muse.ai 生成描述）",
    titleOriginal: item.titleOriginal || "",
    summaryZh: item.summaryDisplay,
    body: item.titleOriginal,
    category: categoryMap[item.categories[0]] ?? "tips",
    tags: [...item.categories, item.platform, item.author ?? ""].filter(Boolean),
    verification: "未核實",
    updatedAt: item.created ?? data.generatedAt.slice(0, 10),
    dateLabel: item.created ? `原始發布日期 ${item.created}` : "原始日期未提供",
  }));
}
