import {
  type ContentNature,
  type Grade,
  type ReadStatus,
  type VerificationStatus,
} from "./types.ts";
import { hasPublishableSpatialInformation } from "./spatial.ts";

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

/** Only non-empty, authored locations/mapInfo qualify for publication. */
export function publishBlocker(item: {
  locations?: unknown;
  mapInfo?: unknown;
}): string | null {
  return hasPublishableSpatialInformation(item)
    ? null
    : "缺少有效的 locations 或 mapInfo 資訊";
}

/** 公開情報的警示文字；同一警示只顯示一次。 */
export function getPublishWarnings(item: {
  credibility?: Grade;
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
