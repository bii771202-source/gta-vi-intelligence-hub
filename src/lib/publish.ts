import {
  PUBLISHED_GRADES,
  type CategorySlug,
  type ContentNature,
  type Grade,
  type ReadStatus,
  type VerificationStatus,
} from "./types.ts";

type PublishSource = {
  sourceRef?: string;
  sourceId?: string;
  sourceKind?: "official" | "media" | "community" | "wiki";
  verificationEligible?: boolean;
  independenceGroup?: string;
  url?: string;
  readStatus?: ReadStatus;
  readLimit?: string;
  relation?: string;
};

/** 正規化網址，避免追蹤參數或網址格式造成重複計數。 */
function normalizedSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;

    url.hash = "";
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_|fbclid$|gclid$|ref$)/i.test(key)) {
        url.searchParams.delete(key);
      }
    }
    url.searchParams.sort();

    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    const path = url.pathname.replace(/\/+$/, "") || "/";
    return `${url.protocol}//${host}${path}${url.search}`;
  } catch {
    return null;
  }
}

/**
 * partially_verified 的最低來源門檻：
 * 至少一筆有明確來源、可讀取且直接關聯的來源。
 */
export function hasReadableDirectSourceEvidence(item: {
  sources?: PublishSource[];
}): boolean {
  return (item.sources ?? []).some((source) => {
    if (
      !source.sourceRef ||
      !source.sourceId ||
      !source.url ||
      source.relation ||
      source.readLimit ||
      (source.readStatus !== "full_content" &&
        source.readStatus !== "partial_content")
    ) {
      return false;
    }

    return normalizedSourceUrl(source.url) !== null;
  });
}

/**
 * verified 的來源門檻：
 * 一個合格官方來源，或兩個不同且明確登錄獨立群組的合格媒體來源。
 */
export function hasVerifiedSourceEvidence(item: {
  contentNature?: ContentNature;
  sources?: PublishSource[];
}): boolean {
  if (
    item.contentNature === "community_speculation" ||
    item.contentNature === "rumor"
  ) {
    return false;
  }

  const eligible = (item.sources ?? []).flatMap((source) => {
    if (
      !source.sourceRef ||
      !source.sourceId ||
      !source.url ||
      !source.verificationEligible ||
      source.relation ||
      source.readLimit ||
      (source.readStatus !== "full_content" &&
        source.readStatus !== "partial_content")
    ) {
      return [];
    }

    const url = normalizedSourceUrl(source.url);
    return url ? [{ ...source, normalizedUrl: url }] : [];
  });

  if (
    eligible.some((source) => source.sourceKind === "official")
  ) {
    return true;
  }

  const media = eligible.filter(
    (source) =>
      source.sourceKind === "media" &&
      Boolean(source.independenceGroup),
  );

  for (let i = 0; i < media.length; i++) {
    for (let j = i + 1; j < media.length; j++) {
      const a = media[i]!;
      const b = media[j]!;

      if (
        a.sourceId !== b.sourceId &&
        a.independenceGroup !== b.independenceGroup &&
        a.normalizedUrl !== b.normalizedUrl
      ) {
        return true;
      }
    }
  }

  return false;
}

/** 系統計算後的主張查證狀態；不包含 AI 可自行輸入的 pending。 */
type ClaimVerificationStatus = Exclude<VerificationStatus, "pending">;

type ClaimForVerification = {
  id: string;
  text: string;
  sourceRefs: string[];
  contentNature: ContentNature;
};

/**
 * 單項主張的查證狀態。
 * 所有 sourceRef 必須唯一匹配；任何缺失或不唯一都採取保守判定。
 */
export function getClaimVerificationStatus(
  claim: ClaimForVerification,
  sources: PublishSource[],
): ClaimVerificationStatus {
  if (claim.sourceRefs.length === 0) return "unverified";

  if (new Set(claim.sourceRefs).size !== claim.sourceRefs.length) {
    return "unverified";
  }

  const matchedSources: PublishSource[] = [];

  for (const sourceRef of claim.sourceRefs) {
    const matches = sources.filter(
      (source) => source.sourceRef === sourceRef,
    );

    if (matches.length !== 1) return "unverified";
    matchedSources.push(matches[0]!);
  }

  if (
    hasVerifiedSourceEvidence({
      contentNature: claim.contentNature,
      sources: matchedSources,
    })
  ) {
    return "verified";
  }

  if (hasReadableDirectSourceEvidence({ sources: matchedSources })) {
    return "partially_verified";
  }

  return "unverified";
}

/** 多項主張的整體查證狀態；任何未完全核實的混合結果都不標為 verified。 */
export function getClaimsVerificationStatus(
  claims: ClaimForVerification[],
  sources: PublishSource[],
): ClaimVerificationStatus {
  if (claims.length === 0) return "unverified";

  const statuses = claims.map((claim) =>
    getClaimVerificationStatus(claim, sources),
  );

  if (statuses.every((status) => status === "verified")) {
    return "verified";
  }

  if (statuses.every((status) => status === "unverified")) {
    return "unverified";
  }

  return "partially_verified";
}

type PublishStep = {
  sourceIds: string[];
};

/** 回傳不得發布的原因；可以發布則回傳 null。 */
export function publishBlocker(item: {
  credibility: Grade;
  testRecords?: { platform: string; gameVersion: string; testedAt: string; steps: string[] }[];
  humanReviewed?: boolean;
  contentNature?: ContentNature;
  verificationStatus?: VerificationStatus;
  expired?: unknown;
  category?: CategorySlug;
  chapter?: string;
  chapterSourceIds?: string[];
  steps?: PublishStep[];
  sources?: PublishSource[];
}): string | null {
  if (!(PUBLISHED_GRADES as readonly Grade[]).includes(item.credibility)) {
    return `${item.credibility} 級不收錄`;
  }
  if (item.credibility === "A") {
    if (!item.testRecords || item.testRecords.length === 0) {
      return "A 級資料缺少平台、版本與實測步驟紀錄";
    }
    if (item.humanReviewed !== true) {
      return "A 級實測紀錄尚未經人工審核";
    }
  }
  if (item.expired) return "已過期的資料不收錄";
  if (
    item.verificationStatus !== "verified" &&
    item.verificationStatus !== "partially_verified" &&
    item.verificationStatus !== "unverified"
  ) {
    return "查證狀態缺失或仍待查證，不予公開";
  }

  if (
    item.verificationStatus === "verified" &&
    !hasVerifiedSourceEvidence({
      contentNature: item.contentNature,
      sources: item.sources,
    })
  ) {
    return "已核實資料缺少符合政策的來源證據";
  }

  if (
    item.verificationStatus === "partially_verified" &&
    !hasReadableDirectSourceEvidence({
      sources: item.sources,
    })
  ) {
    return "部分核實資料缺少直接且可讀取的來源證據";
  }

  const needsChapterEvidence =
    item.category === "main-missions" ||
    item.category === "side-missions" ||
    item.category === "easter-eggs";

  if (
    needsChapterEvidence &&
    item.chapter &&
    item.chapter !== "未標示"
  ) {
    const chapterRefs = item.chapterSourceIds ?? [];

    if (chapterRefs.length === 0) {
      return "章節缺少來源依據，不能發布未經證實的章節";
    }

    if (new Set(chapterRefs).size !== chapterRefs.length) {
      return "章節來源 sourceRef 重複，無法確認章節依據";
    }

    const sources = item.sources ?? [];

    for (const sourceRef of chapterRefs) {
      const matches = sources.filter(
        (source) => source.sourceRef === sourceRef,
      );

      if (matches.length !== 1) {
        return `章節引用的來源不存在或不唯一：${sourceRef}`;
      }

      const source = matches[0]!;

      if (source.relation) {
        return `章節引用非直接來源：${sourceRef}`;
      }

      if (
        source.readLimit ||
        (source.readStatus !== "full_content" &&
          source.readStatus !== "partial_content")
      ) {
        return `章節引用的來源尚無可用內容讀取紀錄：${sourceRef}`;
      }
    }
  }

  const isMission =
    item.category === "main-missions" ||
    item.category === "side-missions";

  if (isMission && (!item.steps || item.steps.length === 0)) {
    return "任務缺少有來源依據的攻略步驟，不予公開";
  }

  if (item.steps && item.steps.length > 0) {
    const sources = item.sources ?? [];
    const refs = sources
      .map((source) => source.sourceRef)
      .filter((ref): ref is string => Boolean(ref));

    if (new Set(refs).size !== refs.length) {
      return "單篇來源 sourceRef 重複，無法確認步驟依據";
    }

    for (const [index, step] of item.steps.entries()) {
      if (!step.sourceIds.length) {
        return `第 ${index + 1} 個步驟缺少來源依據`;
      }

      for (const sourceId of step.sourceIds) {
        const matches = sources.filter(
          (source) => source.sourceRef === sourceId,
        );

        if (matches.length !== 1) {
          return `第 ${index + 1} 個步驟引用的來源不存在或不唯一：${sourceId}`;
        }

        const source = matches[0]!;
        if (source.relation) {
          return `第 ${index + 1} 個步驟引用非直接來源：${sourceId}`;
        }

        if (
          source.readLimit ||
          (source.readStatus !== "full_content" &&
            source.readStatus !== "partial_content")
        ) {
          return `第 ${index + 1} 個步驟引用的來源尚無可用內容讀取紀錄：${sourceId}`;
        }
      }
    }
  }

  return null;
}

/** 公開情報的警示文字；同一警示只顯示一次。 */
export function getPublishWarnings(item: {
  credibility: Grade;
  contentNature?: ContentNature;
  verificationStatus?: VerificationStatus;
}): string[] {
  const warnings: string[] = [];
  if (item.credibility === "D" || item.contentNature === "rumor") {
    warnings.push("未證實爆料");
  }
  if (item.contentNature === "community_speculation") {
    warnings.push("社群推測，非已證實事實");
  }
  if (item.verificationStatus === "unverified") {
    warnings.push("尚未獲得可靠證實");
  }
  if (item.verificationStatus === "partially_verified") {
    warnings.push("部分核實，請查看來源");
  }
  return [...new Set(warnings)];
}
