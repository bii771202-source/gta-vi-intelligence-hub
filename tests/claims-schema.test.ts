import assert from "node:assert/strict";
import { test } from "node:test";

import {
  aiSchema,
  claimSchema,
  claimsSchema,
  entrySchema,
  intakeAiSchema,
} from "../src/lib/types.ts";

const legacyAi = {
  id: "legacy-entry",
  titleZh: "舊資料",
  summaryZh: "舊版摘要",
  generatedBy: "legacy-import",
  generatedAt: "2026-12-14",
};

const validClaim = {
  id: "claim-001",
  text: "Jason 是 GTA VI 的兩位主角之一。",
  sourceRefs: ["rockstar-vi-001"],
  contentNature: "factual_claim" as const,
};

test("A 級實測紀錄欄位要求平台、版本、日期與重現步驟", () => {
  const base = {
    id: "tested-entry",
    category: "tips",
    tags: [],
    credibility: "A",
    credibilityReason: "本站實測。",
    prelaunch: false,
    updatedAt: "2026-12-16",
  };
  const valid = {
    platform: "PS5",
    gameVersion: "1.0.0",
    testedAt: "2026-12-16",
    steps: ["啟動遊戲", "依照步驟重現"],
  };
  assert.equal(entrySchema.safeParse({ ...base, testRecords: [valid] }).success, true);
  assert.equal(entrySchema.safeParse({ ...base, testRecords: [{ ...valid, steps: [] }] }).success, false);
});

test("舊版 aiSchema 沒有 claims 仍可正常解析", () => {
  const result = aiSchema.safeParse(legacyAi);
  assert.equal(result.success, true);
});

test("地點與地圖資訊可由編輯者填入 entries，但 AI schema 拒絕自行輸出", () => {
  const metadata = {
    id: "spatial-entry", category: "locations", tags: [], prelaunch: false,
    updatedAt: "2026-12-16", locations: ["source-backed test fixture"],
  };
  assert.equal(entrySchema.safeParse(metadata).success, true);
  assert.equal(entrySchema.safeParse({
    ...metadata,
    locations: undefined,
    mapInfo: { label: "fixture" },
    spatialEvidence: [{ field: "mapInfo", value: "fixture", sourceRef: "source-one" }],
  }).success, true);
  assert.equal(aiSchema.safeParse({ ...legacyAi, locations: ["invented location"] }).success, false);
  assert.equal(intakeAiSchema.safeParse({ ...legacyAi, claims: [validClaim], mapInfo: { label: "invented map reference" } }).success, false);
  assert.equal(aiSchema.safeParse({ ...legacyAi, spatialEvidence: [{ field: "locations", value: "invented", sourceRef: "source-one" }] }).success, false);
});

test("舊版 aiSchema 有 claims 時也可解析", () => {
  const result = aiSchema.safeParse({
    ...legacyAi,
    claims: [validClaim],
  });
  assert.equal(result.success, true);
});

test("新版 intakeAiSchema 必須提供至少一項 claims", () => {
  assert.equal(intakeAiSchema.safeParse(legacyAi).success, false);

  assert.equal(
    intakeAiSchema.safeParse({
      ...legacyAi,
      claims: [validClaim],
    }).success,
    true,
  );
});

test("沒有來源的主張允許保留，sourceRefs 可為空陣列", () => {
  assert.equal(
    claimSchema.safeParse({
      ...validClaim,
      sourceRefs: [],
    }).success,
    true,
  );
});

test("claim 接受三種合法內容性質", () => {
  for (const contentNature of [
    "factual_claim",
    "community_speculation",
    "rumor",
  ]) {
    assert.equal(
      claimSchema.safeParse({ ...validClaim, contentNature }).success,
      true,
    );
  }
});

test("claim 必須具備有效 ID、文字、來源參照及內容性質", () => {
  for (const invalid of [
    { ...validClaim, id: "Invalid_ID" },
    { ...validClaim, text: "   " },
    { ...validClaim, sourceRefs: ["Invalid_ID"] },
    { ...validClaim, contentNature: "guess" },
  ]) {
    assert.equal(claimSchema.safeParse(invalid).success, false);
  }
});

test("同一 claim 不可重複引用相同 sourceRef", () => {
  assert.equal(
    claimSchema.safeParse({
      ...validClaim,
      sourceRefs: ["source-one", "source-one"],
    }).success,
    false,
  );
});

test("同一筆 claims 不可使用重複 claim ID", () => {
  assert.equal(
    claimsSchema.safeParse([
      validClaim,
      { ...validClaim, text: "另一項主張" },
    ]).success,
    false,
  );
});

test("claims 不可為空陣列", () => {
  assert.equal(claimsSchema.safeParse([]).success, false);
});

test("claim 不接受 AI 自行填寫 verificationStatus", () => {
  assert.equal(
    claimSchema.safeParse({
      ...validClaim,
      verificationStatus: "verified",
    }).success,
    false,
  );
});
