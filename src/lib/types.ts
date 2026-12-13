import { z } from "zod";

export const GRADES = ["S", "A", "B", "C", "D", "X"] as const;
export type Grade = (typeof GRADES)[number];
/** 前台只收錄這些等級；D、X 不發布。 */
export const PUBLISHED_GRADES = ["S", "A", "B", "C"] as const satisfies readonly Grade[];

/** 查證進度，與可信度（證據等級）分開。 */
export const VERIFICATION_STATUSES = ["verified", "partially_verified", "pending", "unverified"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];
export const VERIFICATION_LABEL: Record<VerificationStatus, string> = {
  verified: "已核實",
  partially_verified: "部分核實",
  pending: "待查證",
  unverified: "尚未獲得可靠證實",
};

/** 非直接支撐內容的來源，需標明關係；不計入 S / B 的來源條件。 */
export const RELATION_LABEL = {
  warning: "警告依據",
  context: "後續事件參考（不能證明原傳聞）",
  supersedes: "取代本公告的後續公告",
} as const;

export const CATEGORIES = [
  { slug: "tips", name: "實用技巧與機制", desc: "操作方式、系統機制與上手要點" },
  { slug: "money", name: "金錢與寶藏", desc: "收入來源與資金保管" },
  { slug: "vehicles", name: "車輛", desc: "汽車、船隻與取得方式" },
  { slug: "weapons", name: "武器與裝備", desc: "槍械、配件與購買地點" },
  { slug: "characters", name: "角色資料", desc: "主角與登場人物" },
  { slug: "locations", name: "地圖與地點", desc: "Leonida 各地區與設施" },
  { slug: "main-missions", name: "主線任務", desc: "劇情任務流程與卡關解法" },
  { slug: "side-missions", name: "支線任務", desc: "陌生人事件與可選任務" },
  { slug: "collectibles", name: "收藏品", desc: "可收集物件與位置" },
  { slug: "easter-eggs", name: "隱藏彩蛋", desc: "隱藏地點與致敬橋段" },
] as const;

export type CategorySlug = (typeof CATEGORIES)[number]["slug"];
const slugs = CATEGORIES.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]];

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "ID 只能用小寫英數與連字號");
const date = z.iso.date();

/** 來源只讀到一部分時標示。沒有標示不代表經過逐字或人工閱讀。 */
export const READ_LIMIT_LABEL = {
  title_and_first_sentence: "來源限制：目前僅核對標題與首句，未能讀取全文。",
} as const;

export const sourceSchema = z.strictObject({
  id,
  name: z.string().min(1),
  kind: z.enum(["official", "media", "community", "wiki"]),
  homepage: z.url(),
});

export const rawSchema = z.strictObject({
  id,
  sources: z
    .array(
      z.strictObject({
        sourceId: id,
        titleOriginal: z.string().min(1),
        url: z.url({ protocol: /^https?$/ }),
        language: z.string().min(2),
        publishedAt: date.nullable(),
        retrievedAt: date,
        readLimit: z.enum(Object.keys(READ_LIMIT_LABEL) as (keyof typeof READ_LIMIT_LABEL)[]).optional(),
        relation: z.enum(Object.keys(RELATION_LABEL) as (keyof typeof RELATION_LABEL)[]).optional(),
      }),
    )
    .min(1),
});

export const aiSchema = z.strictObject({
  id,
  titleZh: z.string().min(1),
  summaryZh: z.string().min(1),
  generatedBy: z.string().min(1),
  generatedAt: date,
});

export const entrySchema = z.strictObject({
  id,
  category: z.enum(slugs),
  tags: z.array(z.string().min(1)),
  credibility: z.enum(GRADES),
  credibilityReason: z.string().min(1),
  prelaunch: z.boolean(),
  updatedAt: date,
  featured: z.boolean().optional(),
  verificationStatus: z.enum(VERIFICATION_STATUSES).optional(),
  /** 時效狀態，與查證狀態分開：過期不代表曾被證實，未證實也不代表過期。 */
  expired: z.strictObject({ note: z.string().min(1) }).optional(),
});

export const humanSchema = z.strictObject({
  id,
  reviewedBy: z.string().min(1),
  reviewedAt: date,
  titleZh: z.string().min(1).optional(),
  summaryZh: z.string().min(1).optional(),
  credibility: z.enum(GRADES).optional(),
  note: z.string().optional(),
});

/** content/guides 的 frontmatter。未知欄位（例如拼錯的核准欄位）會讓建置失敗。 */
export const guideSchema = z.strictObject({
  title: z.string().min(1),
  summary: z.string().min(1),
  category: z.enum(slugs),
  updatedAt: date,
  refs: z.array(id),
  /** 以下三欄只能由審核者本人填寫；三欄都沒有代表草稿。 */
  approvedBy: z.string().trim().min(1).optional(),
  approvedAt: date.optional(),
  approvedHash: z.string().regex(/^[0-9a-f]{64}$/, "必須是 64 碼小寫 SHA-256").optional(),
});

export type Guide = z.infer<typeof guideSchema> & { slug: string; body: string };

export type Source = z.infer<typeof sourceSchema>;
export type Raw = z.infer<typeof rawSchema>;
export type AiText = z.infer<typeof aiSchema>;
export type EntryMeta = z.infer<typeof entrySchema>;
export type Human = z.infer<typeof humanSchema>;

export interface Entry extends EntryMeta {
  titleZh: string;
  summaryZh: string;
  humanReviewed: boolean;
  sources: (Raw["sources"][number] & { sourceName: string })[];
  publishedAt: string | null;
  raw: Raw;
  ai: AiText;
  human: Human | null;
}
