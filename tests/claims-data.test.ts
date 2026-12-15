import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("getEntries 整合計算各項主張的查證狀態", async () => {
  const repo = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gta-claims-data-"));

  try {
    fs.cpSync(
      path.join(repo, "data"),
      path.join(tmp, "data"),
      { recursive: true },
    );

    const entryPath = path.join(tmp, "data/entries/character-jason.json");
    const rawPath = path.join(tmp, "data/raw/character-jason.json");
    const aiPath = path.join(tmp, "data/ai/character-jason.json");

    const entry = JSON.parse(fs.readFileSync(entryPath, "utf8"));
    const raw = JSON.parse(fs.readFileSync(rawPath, "utf8"));
    const ai = JSON.parse(fs.readFileSync(aiPath, "utf8"));

    // 有逐項主張時，整體查證狀態應由各項主張結果計算。
    entry.verificationStatus = "unverified";

    // 官方來源：具核實資格且可讀取全文。
    raw.sources[0] = {
      ...raw.sources[0],
      sourceRef: "rockstar-jason",
      readStatus: "full_content",
    };

    // 媒體來源：可讀取全文，但來源登錄資料未授予核實資格。
    raw.sources.push({
      sourceId: "nag",
      sourceRef: "nag-jason",
      titleOriginal: "GTA 6 Test Article",
      url: "https://www.nag.co.za/2026/11/23/gta-6-beginners-guide/",
      language: "en",
      publishedAt: null,
      retrievedAt: "2026-12-10",
      readStatus: "full_content",
    });

    const claims = [
      {
        id: "claim-official",
        text: "由官方來源支持的測試主張",
        sourceRefs: ["rockstar-jason"],
        contentNature: "factual_claim",
      },
      {
        id: "claim-media",
        text: "由未具核實資格的媒體來源支持的測試主張",
        sourceRefs: ["nag-jason"],
        contentNature: "factual_claim",
      },
      {
        id: "claim-no-source",
        text: "沒有來源的測試主張",
        sourceRefs: [],
        contentNature: "factual_claim",
      },
    ];

    ai.claims = claims;

    fs.writeFileSync(entryPath, JSON.stringify(entry, null, 2));
    fs.writeFileSync(rawPath, JSON.stringify(raw, null, 2));
    fs.writeFileSync(aiPath, JSON.stringify(ai, null, 2));

    process.chdir(tmp);

    // 必須在切換工作目錄後才載入 data.ts。
    const { getEntries } = await import("../src/lib/data.ts");
    const result = getEntries();
    const actual = result.find((item) => item.id === "character-jason");

    assert.ok(actual, "應能取得 character-jason");

    assert.deepEqual(
      actual.verifiedClaims.map((claim) => ({
        id: claim.id,
        verificationStatus: claim.verificationStatus,
      })),
      [
        {
          id: "claim-official",
          verificationStatus: "verified",
        },
        {
          id: "claim-media",
          verificationStatus: "partially_verified",
        },
        {
          id: "claim-no-source",
          verificationStatus: "unverified",
        },
      ],
    );

    // AI 原始 claims 不應被寫入系統計算出的查證狀態。
    assert.deepEqual(actual.ai.claims, claims);

    // 混合已核實、部分核實與未核實主張，整體只能是部分核實。
    assert.equal(actual.verificationStatus, "partially_verified");

    // raw 原始來源也不應混入計算結果。
    assert.ok(
      actual.raw.sources.every(
        (source) => !("verificationStatus" in source),
      ),
    );
  } finally {
    process.chdir(repo);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
