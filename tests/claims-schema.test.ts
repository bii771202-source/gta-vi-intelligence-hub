import assert from "node:assert/strict";
import { test } from "node:test";

import {
  aiSchema,
  claimSchema,
  claimsSchema,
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

test("舊版 aiSchema 沒有 claims 仍可正常解析", () => {
  const result = aiSchema.safeParse(legacyAi);
  assert.equal(result.success, true);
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
