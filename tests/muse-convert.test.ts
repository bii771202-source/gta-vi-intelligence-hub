import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { test } from "node:test";

test("Muse 轉換只產生隔離報告，保留原始資料且不建立 claims", () => {
  const repo = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gta-muse-"));
  const dataDir = path.join(tmp, "data/muse");
  fs.mkdirSync(dataDir, { recursive: true });

  const social = {
    total: 2,
    items: [
      {
        platform: "Instagram",
        titleOriginal: "原始標題",
        titleKind: "original",
        url: "[原始貼文](https://www.instagram.com/reel/example/)",
        credibility: "C",
        verificationStatus: "partially_verified",
        summaryOriginal: "未經獨立核實的遊戲主張。Screen Rant [攻略](https://screenrant.com/gta-6-improve-criminal-profile-fast/)；GTA Guide [等級](https://gta.guide/gta-6/guides/criminal-profile-levels)；Insider Gaming [說明](https://insider-gaming.com/all-criminal-profiles-explained-gta-6/)。",
        categories: ["隱藏彩蛋"],
      },
      {
        platform: "Threads",
        titleOriginal: "錯誤網域",
        titleKind: "description",
        url: "https://example.com/post",
        credibility: "C",
        verificationStatus: "partially_verified",
      },
    ],
  };

  const video = {
    videos: [
      {
        video_id: "test-video",
        url: "https://www.youtube.com/watch?v=test-video",
        titleOriginal: "測試影片",
        gemini_report_status: "not_provided_to_muse",
        has_verifiable_screenshot: false,
        segments: [
          {
            evidence_type: "description",
            source_status: "available",
            claim_status: "unverified",
            text_origin: "unknown",
            is_creator_claim: true,
            original_text: "公開描述文字",
            translated_text: "翻譯文字",
            timestamp: "0:14",
            screenshot_reference: null,
          },
          {
            evidence_type: "gameplay",
            source_status: "unknown_pending_gemini_report",
            claim_status: "not_assessed",
            text_origin: "unknown",
            is_creator_claim: false,
            original_text: null,
            translated_text: null,
            timestamp: null,
            screenshot_reference: null,
          },
        ],
      },
    ],
  };

  const socialPath = path.join(dataDir, "social-guides-batch1.json");
  const videoPath = path.join(dataDir, "video-guides.example.v2.1.json");
  fs.writeFileSync(socialPath, JSON.stringify(social));
  fs.writeFileSync(videoPath, JSON.stringify(video));

  const originalSocial = fs.readFileSync(socialPath, "utf8");
  const originalVideo = fs.readFileSync(videoPath, "utf8");

  try {
    const script = path.join(repo, "scripts/muse-convert.ts");
    const tsx = path.join(repo, "node_modules/.bin/tsx");

    execFileSync(tsx, [script], { cwd: tmp, stdio: "pipe" });

    const reportPath = path.join(dataDir, "conversion-report-v2.json");
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));

    assert.equal(report.summary.socialTotal, 2);
    assert.equal(report.summary.socialQuarantined, 2);
    assert.equal(report.summary.videoTotal, 1);
    assert.equal(report.summary.videoSegments, 2);
    assert.equal(report.summary.claimsCreated, 0);
    assert.equal(report.summary.officialEntriesCreated, 0);

    assert.equal(report.social[0].sourceUrl, "https://www.instagram.com/reel/example/");
    assert.equal(report.social[0].externalSources.length, 3);
    assert.deepEqual(
      report.social[0].externalSources.map((source: { sourceName: string }) => source.sourceName),
      ["Screen Rant", "GTA Guide", "Insider Gaming"],
    );
    assert.ok(report.social[0].externalSources.every(
      (source: { independenceStatus: string }) => source.independenceStatus === "unknown",
    ));
    assert.ok(report.social[0].reasons.includes(
      "external_sources_mentioned_independence_not_assessed",
    ));
    assert.equal(report.social[0].legacyCredibility, "C");
    assert.equal(report.social[0].verificationStatus, "unverified");
    assert.ok(report.social[0].reasons.includes(
      "social_post_is_not_independent_gameplay_verification",
    ));
    assert.ok(report.social[1].reasons.includes("platform_url_host_mismatch"));

    assert.equal(report.videos[0].segments[0].originalText, "公開描述文字");
    assert.equal(report.videos[0].segments[1].sourceStatus, "unknown_pending_gemini_report");
    assert.equal(report.videos[0].segments[1].screenshotReference, null);

    assert.equal(fs.readFileSync(socialPath, "utf8"), originalSocial);
    assert.equal(fs.readFileSync(videoPath, "utf8"), originalVideo);
    assert.equal(fs.existsSync(path.join(tmp, "data/inbox")), false);

    const firstReport = fs.readFileSync(reportPath, "utf8");
    execFileSync(tsx, [script], { cwd: tmp, stdio: "pipe" });
    const backups = fs.readdirSync(dataDir).filter((name: string) => name.startsWith("conversion-report-v2.json.backup-"));
    assert.equal(backups.length, 1);
    assert.equal(fs.readFileSync(path.join(dataDir, backups[0]!), "utf8"), firstReport);
    assert.equal(JSON.parse(fs.readFileSync(reportPath, "utf8")).summary.socialQuarantined, 2);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
