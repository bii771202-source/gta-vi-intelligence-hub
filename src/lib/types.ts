import { z } from "zod";

export const GRADES = ["S", "A", "B", "C", "D", "X"] as const;
export type Grade = (typeof GRADES)[number];
/** 前台允許 S、A、B、C、D；X 不作為一般公開內容。 */
export const PUBLISHED_GRADES = ["S", "A", "B", "C", "D"] as const satisfies readonly Grade[];

/** 內容性質與證據等級、查證進度分開判定。 */
export const CONTENT_NATURES = [
  "factual_claim",
  "community_speculation",
  "rumor",
] as const;

export type ContentNature = (typeof CONTENT_NATURES)[number];

export const CONTENT_NATURE_LABEL: Record<ContentNature, string> = {
  factual_claim: "事實性說法",
  community_speculation: "社群推測",
  rumor: "未證實爆料",
};

/** 來源實際可讀取程度。 */
export const READ_STATUSES = [
  "full_content",
  "partial_content",
  "metadata_only",
  "inaccessible",
] as const;

export type ReadStatus = (typeof READ_STATUSES)[number];

export const READ_STATUS_LABEL: Record<ReadStatus, string> = {
  full_content: "已讀取可取得的內容",
  partial_content: "僅讀取部分內容",
  metadata_only: "僅取得標題或基本資訊",
  inaccessible: "來源目前無法讀取",
};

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
  { slug: "vehicles", name: "載具", desc: "汽車、船隻與取得方式" },
  { slug: "weapons", name: "武器與裝備", desc: "槍械、配件與購買地點" },
  { slug: "characters", name: "角色資料", desc: "主角與登場人物" },
  { slug: "locations", name: "地圖與地點", desc: "Leonida 各地區與設施" },
  { slug: "main-missions", name: "主線任務", desc: "劇情任務流程與卡關解法" },
  { slug: "side-missions", name: "支線任務", desc: "陌生人事件與可選任務" },
  { slug: "collectibles", name: "收藏品", desc: "可收集物件與位置" },
  { slug: "easter-eggs", name: "隱藏彩蛋", desc: "隱藏地點與致敬橋段" },
  { slug: "clothing", name: "服裝與穿搭", desc: "服裝、套裝與穿搭取得方式" },
  { slug: "hairstyles", name: "髮型與造型", desc: "髮型、鬍鬚與外觀造型" },
  { slug: "businesses", name: "商店與商業設施", desc: "商店、服務設施與商業場所" },
  { slug: "properties", name: "房產與安全屋", desc: "房產、安全屋與可取得地點" },
  { slug: "activities", name: "活動與休閒玩法", desc: "競賽、娛樂與其他活動" },
  { slug: "chapters", name: "章節攻略", desc: "解鎖、分歧與結局" },
  { slug: "items", name: "道具", desc: "消耗品與工具" },
  { slug: "cheats", name: "作弊碼", desc: "輸入與限制" },
  { slug: "wildlife", name: "動物", desc: "野生動物與魚類" },
  { slug: "accessories", name: "配件與刺青", desc: "手錶、飾品及刺青" },
  { slug: "puzzles", name: "解謎", desc: "密碼與機關" },
  { slug: "trophies", name: "獎盃與成就", desc: "白金與完成度" },
  { slug: "challenges", name: "挑戰", desc: "靶場、競速與特技" },
  { slug: "radio", name: "電台與音樂", desc: "頻道、曲目與談話節目" },
  { slug: "crime", name: "犯罪與搶劫", desc: "據點、通緝與逃脫" },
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
  /** 必須經過來源審核才可設為 true；預設不具核實資格。 */
  verificationEligible: z.boolean().default(false),
  /** 同一出版者或關聯媒體集團使用相同群組。 */
  independenceGroup: id.optional(),
});

export const rawSchema = z.strictObject({
  id,
  sources: z
    .array(
      z.strictObject({
        sourceId: id,
        /** 單篇來源唯一識別碼；舊資料可缺省。 */
        sourceRef: id.optional(),
        titleOriginal: z.string().min(1),
        url: z.url({ protocol: /^https?$/ }),
        language: z.string().min(2),
        publishedAt: date.nullable(),
        retrievedAt: date,
        readStatus: z.enum(READ_STATUSES).optional(),
        platform: z.string().trim().min(1).optional(),
        creator: z.string().trim().min(1).optional(),
        readLimit: z.enum(Object.keys(READ_LIMIT_LABEL) as (keyof typeof READ_LIMIT_LABEL)[]).optional(),
        relation: z.enum(Object.keys(RELATION_LABEL) as (keyof typeof RELATION_LABEL)[]).optional(),
      }),
    )
    .min(1),
});

/** 單項主張：查證狀態由系統計算，不接受 AI 自行指定。 */
export const claimSchema = z.strictObject({
  id,
  text: z.string().trim().min(1),
  /** 引用 raw.sources[].sourceRef；空陣列代表目前沒有可用來源。 */
  sourceRefs: z.array(id).refine(
    (refs) => new Set(refs).size === refs.length,
    "同一主張不可重複引用相同來源",
  ),
  contentNature: z.enum(CONTENT_NATURES),
});

/** 一筆新情報至少要有一項主張，且 claim ID 不可重複。 */
export const claimsSchema = z.array(claimSchema).min(1).superRefine(
  (claims, ctx) => {
    const seen = new Set<string>();
    claims.forEach((claim, index) => {
      if (seen.has(claim.id)) {
        ctx.addIssue({
          code: "custom",
          path: [index, "id"],
          message: `重複的 claim ID：${claim.id}`,
        });
      }
      seen.add(claim.id);
    });
  },
);

export const aiSchema = z.strictObject({
  id,
  titleZh: z.string().min(1),
  summaryZh: z.string().min(1),
  /** 舊資料可缺省；新 Intake 必須使用 intakeAiSchema。 */
  claims: claimsSchema.optional(),
  /** 任務攻略步驟；每一步必須有來源依據，不得由 AI 補造。 */
  steps: z.array(
    z.strictObject({
      title: z.string().trim().min(1),
      description: z.string().trim().min(1),
      /** 必須引用 raw.sources[].sourceRef，不可引用媒體 sourceId。 */
      sourceIds: z.array(id).min(1),
    }),
  ).optional(),
  generatedBy: z.string().min(1),
  generatedAt: date,
});

/** 新 Intake 的 AI 資料必須逐項提供 claims。 */
export const intakeAiSchema = aiSchema.extend({
  claims: claimsSchema,
});

export const spatialEvidenceSchema = z.strictObject({
  field: z.enum(["locations", "mapInfo"]),
  /** Exact non-empty leaf text in the corresponding spatial field. */
  value: z.string().trim().min(1),
  /** Must resolve to exactly one raw.sources[].sourceRef on the same entry. */
  sourceRef: id,
  /** Optional short verbatim excerpt; intake verifies it against the fetched text. */
  evidenceQuote: z.string().trim().min(1).max(400).optional(),
});

/** Editor-authored Traditional Chinese labels for existing English spatial values. */
export const locationTranslationSchema = z.strictObject({
  original: z.string().trim().min(1),
  traditionalChinese: z.string().trim().min(1),
  kind: z.enum(["proper_name", "location_description"]),
  /** Existing locations leaf this label translates; does not add spatial evidence. */
  spatialValue: z.string().trim().min(1),
});

export const entrySchema = z.strictObject({
  id,
  category: z.enum(slugs),
  tags: z.array(z.string().min(1)),
  credibility: z.enum(GRADES).optional(),
  credibilityReason: z.string().min(1).optional(),
  /** Spatial values are curated in entries metadata; AI schemas must not emit them. */
  locations: z.unknown().optional(),
  mapInfo: z.unknown().optional(),
  /** Editor-authored source trail for each value in locations/mapInfo. */
  spatialEvidence: z.array(spatialEvidenceSchema).optional(),
  /** Translation metadata only; spatialValue must already exist in locations. */
  locationTranslations: z.array(locationTranslationSchema).optional(),
  /** A 級實測紀錄；真人需記錄平台、版本與可重現步驟。 */
  testRecords: z.array(z.strictObject({
    platform: z.string().trim().min(1),
    gameVersion: z.string().trim().min(1),
    testedAt: date,
    steps: z.array(z.string().trim().min(1)).min(1),
  })).optional(),
  prelaunch: z.boolean(),
  updatedAt: date,
  /** 任務和彩蛋章節；不明時明確顯示未標示，不允許 AI 推測。 */
  chapter: z.string().trim().min(1).default("未標示"),
  /** 非「未標示」章節必須引用 raw.sources[].sourceRef。 */
  chapterSourceIds: z.array(id).min(1).optional(),
  /** 內容性質與證據等級、查證進度分開判定。 */
  contentNature: z.enum(CONTENT_NATURES).default("factual_claim"),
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

export type ClaimVerificationStatus = Exclude<VerificationStatus, "pending">;

export type VerifiedClaim = NonNullable<AiText["claims"]>[number] & {
  verificationStatus: ClaimVerificationStatus;
};
export type EntryMeta = z.infer<typeof entrySchema>;
export type Human = z.infer<typeof humanSchema>;

export interface Entry extends EntryMeta {
  titleZh: string;
  summaryZh: string;
  humanReviewed: boolean;
  verifiedClaims: VerifiedClaim[];
  sources: (Raw["sources"][number] & {
    sourceName: string;
    sourceKind: Source["kind"];
    verificationEligible: boolean;
    independenceGroup?: string;
  })[];
  publishedAt: string | null;
  raw: Raw;
  ai: AiText;
  human: Human | null;
}
