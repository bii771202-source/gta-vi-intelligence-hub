import { pathToFileURL } from "node:url";
import fs from "node:fs";
import path from "node:path";

type JsonObject = Record<string, unknown>;

const DATA_DIR = path.join(process.cwd(), "data/muse");
const SOCIAL_FILE = path.join(DATA_DIR, "social-guides-batch1.json");
const VIDEO_FILE = path.join(DATA_DIR, "video-guides.example.v2.1.json");
const OUTPUT_FILE = path.join(DATA_DIR, "conversion-report-v2.json");

function readJson(file: string): JsonObject {
  const value: unknown = JSON.parse(fs.readFileSync(file, "utf8"));
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${file}：頂層必須是 JSON object`);
  }
  return value as JsonObject;
}

function asObject(value: unknown, label: string): JsonObject {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label}：資料格式錯誤`);
  }
  return value as JsonObject;
}

function asArray(value: unknown, label: string): unknown[] {
  if (!Array.isArray(value)) throw new Error(`${label}：必須是陣列`);
  return value;
}

function unwrapUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  const markdown = input.match(/^\[[^\]]*\]\((https?:\/\/[^)\s]+)\)$/i);
  const candidate = markdown?.[1] ?? input;

  try {
    const url = new URL(candidate);
    if (url.protocol !== "https:" || url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}

function expectedPlatformHost(platform: unknown): string[] {
  switch (platform) {
    case "Instagram":
      return ["instagram.com", "www.instagram.com"];
    case "Threads":
      return ["threads.com", "www.threads.com", "threads.net", "www.threads.net"];
    case "YouTube":
      return ["youtube.com", "www.youtube.com", "youtu.be", "m.youtube.com"];
    default:
      return [];
  }
}

function hostMatches(host: string, allowed: string[]): boolean {
  return allowed.some((domain) => host === domain || host.endsWith(`.${domain}`));
}

const EXTERNAL_SOURCE_NAMES: Record<string, string> = {
  "screenrant.com": "Screen Rant",
  "gta.guide": "GTA Guide",
  "insider-gaming.com": "Insider Gaming",
};

function extractExternalSources(summary: unknown, socialUrl: string | null) {
  if (typeof summary !== "string") return [];

  const sources = new Map<string, {
    url: string;
    domain: string;
    sourceName: string;
    independenceStatus: "unknown";
    attributionStatus: "mentioned_in_social_summary_not_independently_assessed";
  }>();

  const matches = summary.match(/https:\/\/[^\s)\]]+/gi) ?? [];
  for (const match of matches) {
    const url = unwrapUrl(match);
    if (!url) continue;

    const parsed = new URL(url);
    const domain = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const sourceName = EXTERNAL_SOURCE_NAMES[domain];
    if (!sourceName || url === socialUrl) continue;

    sources.set(url, {
      url,
      domain,
      sourceName,
      independenceStatus: "unknown",
      attributionStatus: "mentioned_in_social_summary_not_independently_assessed",
    });
  }

  return [...sources.values()];
}

export function convertSocial(items: unknown[]) {
  const records = items.map((value, index) => {
    const item = asObject(value, `社群第 ${index + 1} 筆`);
    const platform = item.platform;
    const url = unwrapUrl(item.url);
    const allowedHosts = expectedPlatformHost(platform);
    const host = url ? new URL(url).hostname.toLowerCase() : "";
    const reasons: string[] = [];
    const summary = item.summaryOriginal ?? item.summary ?? null;
    const externalSources = extractExternalSources(summary, url);

    if (!allowedHosts.length) reasons.push("unknown_platform");
    if (!url) reasons.push("invalid_or_non_https_url");
    else if (!hostMatches(host, allowedHosts)) reasons.push("platform_url_host_mismatch");

    if (externalSources.length > 0) {
      reasons.push("external_sources_mentioned_independence_not_assessed");
    }
    // 平台貼文只能證明內容曾被發布，不能單獨證明遊戲事實。
    reasons.push("social_post_is_not_independent_gameplay_verification");

    if (item.titleKind === "description") {
      reasons.push("title_is_generated_description_not_original_title");
    }
    if (!item.author) reasons.push("missing_author");
    if (!item.created) reasons.push("missing_created_date");
    if (!item.chapter) reasons.push("chapter_unassigned");

    return {
      recordId: `social-${String(index + 1).padStart(3, "0")}`,
      platform,
      sourceUrl: url,
      originalUrl: item.url ?? null,
      author: item.author ?? null,
      created: item.created ?? null,
      titleOriginal: item.titleOriginal ?? null,
      titleKind: item.titleKind ?? null,
      displayTitleZh: item.displayTitleZh ?? null,
      summaryOriginal: summary,
      externalSources,
      summaryDisplay: item.summaryDisplay ?? null,
      categories: item.categories ?? [],
      legacyCredibility: item.credibility ?? null,
      legacyVerificationStatus: item.verificationStatus ?? null,
      legacyVerification: item.verification ?? null,
      chapter: item.chapter ?? null,
      disposition: "quarantined",
      verificationStatus: "unverified",
      reasons,
    };
  });

  return records;
}

export function convertVideos(videos: unknown[]) {
  return videos.map((value, index) => {
    const video = asObject(value, `影片第 ${index + 1} 筆`);
    const url = unwrapUrl(video.url);
    const segments = asArray(video.segments, `影片 ${String(video.video_id)} segments`);

    return {
      recordId: `video-${String(video.video_id ?? index + 1)}`,
      videoId: video.video_id ?? null,
      url,
      originalUrl: video.url ?? null,
      titleOriginal: video.titleOriginal ?? null,
      channel: video.channel ?? null,
      publishedAt: video.publishedAt ?? null,
      sourceStatus: video.source_status ?? null,
      geminiReportStatus: video.gemini_report_status ?? null,
      hasVerifiableScreenshot: video.has_verifiable_screenshot ?? false,
      guideRefs: video.guide_refs ?? [],
      disposition: "quarantined",
      reasons: [
        ...(!url ? ["invalid_or_non_https_video_url"] : []),
        ...(video.gemini_report_status !== "provided"
          ? ["gemini_report_not_available"] : []),
        ...(video.has_verifiable_screenshot !== true
          ? ["no_verifiable_screenshot"] : []),
        "video_description_does_not_verify_gameplay_claims",
      ],
      segments: segments.map((segmentValue, segmentIndex) => {
        const segment = asObject(
          segmentValue,
          `影片 ${String(video.video_id)} segment ${segmentIndex + 1}`,
        );

        return {
          segmentIndex,
          timestamp: segment.timestamp ?? null,
          evidenceType: segment.evidence_type ?? null,
          sourceStatus: segment.source_status ?? null,
          claimStatus: segment.claim_status ?? null,
          textOrigin: segment.text_origin ?? null,
          isCreatorClaim: segment.is_creator_claim === true,
          originalText: segment.original_text ?? null,
          translatedText: segment.translated_text ?? null,
          extractedSummary: segment.extracted_summary ?? null,
          screenshotReference: segment.screenshot_reference ?? null,
          correctionCandidate: segment.correction_candidate ?? null,
          suspectedAsrError: segment.suspected_asr_error ?? null,
          disposition: "quarantined",
          reason: "segment_evidence_not_independently_verified",
        };
      }),
    };
  });
}

function main() {
  if (!fs.existsSync(SOCIAL_FILE) || !fs.existsSync(VIDEO_FILE)) {
    throw new Error("找不到兩份 Muse.ai 原始 JSON，請確認 data/muse/ 檔案位置");
  }

  const social = readJson(SOCIAL_FILE);
  const video = readJson(VIDEO_FILE);
  const socialItems = asArray(social.items, "social.items");
  const videoItems = asArray(video.videos, "video.videos");

  if (social.total !== socialItems.length) {
    throw new Error("social.total 與 items 實際筆數不一致");
  }

  const socialRecords = convertSocial(socialItems);
  const videoRecords = convertVideos(videoItems);

  const report = {
    generatedAt: new Date().toISOString(),
    tool: "muse-convert",
    version: 1,
    mode: "report_only_no_publication",
    inputs: {
      social: path.basename(SOCIAL_FILE),
      video: path.basename(VIDEO_FILE),
    },
    summary: {
      socialTotal: socialRecords.length,
      socialQuarantined: socialRecords.filter((item) => item.disposition === "quarantined").length,
      videoTotal: videoRecords.length,
      videoQuarantined: videoRecords.filter((item) => item.disposition === "quarantined").length,
      videoSegments: videoRecords.reduce((sum, item) => sum + item.segments.length, 0),
      claimsCreated: 0,
      officialEntriesCreated: 0,
    },
    policy: [
      "Original Muse.ai JSON files are never modified.",
      "Legacy credibility and verification labels are retained as historical metadata only.",
      "Social posts and creator descriptions do not independently verify game facts.",
      "No claims are fabricated from summaries or unavailable video evidence.",
      "All records remain quarantined; this tool does not publish or write to Inbox.",
    ],
    social: socialRecords,
    videos: videoRecords,
  };

  const reportText = `${JSON.stringify(report, null, 2)}\n`;
  const tempFile = `${OUTPUT_FILE}.tmp-${process.pid}`;
  fs.writeFileSync(tempFile, reportText, { flag: "wx" });
  try {
    if (fs.existsSync(OUTPUT_FILE)) {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-");
      let backup = `${OUTPUT_FILE}.backup-${stamp}`;
      for (let index = 1; fs.existsSync(backup); index++) {
        backup = `${OUTPUT_FILE}.backup-${stamp}-${index}`;
      }
      fs.copyFileSync(OUTPUT_FILE, backup, fs.constants.COPYFILE_EXCL);
    }
    fs.renameSync(tempFile, OUTPUT_FILE);
  } catch (error) {
    fs.rmSync(tempFile, { force: true });
    throw error;
  }

  console.log(`轉換報告已建立：${path.relative(process.cwd(), OUTPUT_FILE)}`);
  console.log(`社群資料：${report.summary.socialTotal} 筆，全部隔離`);
  console.log(`影片資料：${report.summary.videoTotal} 支，全部隔離`);
  console.log(`影片 segments：${report.summary.videoSegments} 個`);
  console.log("正式 claims：0；正式情報：0；發布：0");
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) try {
  main();
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
