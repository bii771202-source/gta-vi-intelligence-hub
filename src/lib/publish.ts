import { PUBLISHED_GRADES, type Grade, type VerificationStatus } from "./types.ts";

/** 回傳不得發布的原因；可以發布則回傳 null。 */
export function publishBlocker(item: {
  credibility: Grade;
  verificationStatus?: VerificationStatus;
  expired?: unknown;
}): string | null {
  if (!(PUBLISHED_GRADES as readonly Grade[]).includes(item.credibility)) return `${item.credibility} 級不收錄`;
  if (item.expired) return "已過期的資料不收錄";
  if (item.verificationStatus !== "verified" && item.verificationStatus !== "partially_verified") {
    return "查證狀態必須是 verified 或 partially_verified";
  }
  return null;
}
