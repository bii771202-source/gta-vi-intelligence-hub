import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getClaimVerificationStatus,
  getClaimsVerificationStatus,
} from "../src/lib/publish.ts";

const claim = {
  id: "claim-001",
  text: "測試主張",
  sourceRefs: ["source-001"],
  contentNature: "factual_claim" as const,
};

const officialSource = {
  sourceRef: "source-001",
  sourceId: "rockstar",
  sourceKind: "official" as const,
  verificationEligible: true,
  url: "https://www.rockstargames.com/VI",
  readStatus: "full_content" as const,
};

test("唯一匹配的合格官方來源可核實單項主張", () => {
  assert.equal(
    getClaimVerificationStatus(claim, [officialSource]),
    "verified",
  );
});

test("可讀取但不具核實資格的來源只能部分核實", () => {
  assert.equal(
    getClaimVerificationStatus(claim, [
      { ...officialSource, verificationEligible: false },
    ]),
    "partially_verified",
  );
});

test("社群推測與爆料不可標記為已核實", () => {
  for (const contentNature of [
    "community_speculation",
    "rumor",
  ] as const) {
    assert.equal(
      getClaimVerificationStatus(
        { ...claim, contentNature },
        [officialSource],
      ),
      "partially_verified",
    );
  }
});

test("沒有來源的主張為 unverified", () => {
  assert.equal(
    getClaimVerificationStatus(
      { ...claim, sourceRefs: [] },
      [officialSource],
    ),
    "unverified",
  );
});

test("來源不存在或 sourceRef 不唯一時不得核實", () => {
  assert.equal(
    getClaimVerificationStatus(claim, []),
    "unverified",
  );

  assert.equal(
    getClaimVerificationStatus(claim, [
      officialSource,
      { ...officialSource, sourceId: "another-source" },
    ]),
    "unverified",
  );
});

test("同一主張重複引用 sourceRef 不得核實", () => {
  assert.equal(
    getClaimVerificationStatus(
      { ...claim, sourceRefs: ["source-001", "source-001"] },
      [officialSource],
    ),
    "unverified",
  );
});

test("不可讀取或僅有標題的來源不得核實", () => {
  for (const readStatus of ["metadata_only", "inaccessible"] as const) {
    assert.equal(
      getClaimVerificationStatus(
        claim,
        [{ ...officialSource, readStatus }],
      ),
      "unverified",
    );
  }
});

test("有 readLimit 或非直接關聯的來源不得核實", () => {
  assert.equal(
    getClaimVerificationStatus(
      claim,
      [{
        ...officialSource,
        readLimit: "title_and_first_sentence",
      }],
    ),
    "unverified",
  );

  assert.equal(
    getClaimVerificationStatus(
      claim,
      [{ ...officialSource, relation: "warning" }],
    ),
    "unverified",
  );
});

test("兩個獨立且合格的媒體來源可以核實主張", () => {
  const mediaSources = [
    {
      sourceRef: "source-001",
      sourceId: "media-one",
      sourceKind: "media" as const,
      verificationEligible: true,
      independenceGroup: "publisher-one",
      url: "https://one.example/article",
      readStatus: "full_content" as const,
    },
    {
      sourceRef: "source-002",
      sourceId: "media-two",
      sourceKind: "media" as const,
      verificationEligible: true,
      independenceGroup: "publisher-two",
      url: "https://two.example/article",
      readStatus: "partial_content" as const,
    },
  ];

  assert.equal(
    getClaimVerificationStatus(
      { ...claim, sourceRefs: ["source-001", "source-002"] },
      mediaSources,
    ),
    "verified",
  );
});

test("媒體來源不獨立時只能部分核實", () => {
  const mediaSources = [
    {
      sourceRef: "source-001",
      sourceId: "media-one",
      sourceKind: "media" as const,
      verificationEligible: true,
      independenceGroup: "same-publisher",
      url: "https://one.example/article",
      readStatus: "full_content" as const,
    },
    {
      sourceRef: "source-002",
      sourceId: "media-two",
      sourceKind: "media" as const,
      verificationEligible: true,
      independenceGroup: "same-publisher",
      url: "https://two.example/article",
      readStatus: "full_content" as const,
    },
  ];

  assert.equal(
    getClaimVerificationStatus(
      { ...claim, sourceRefs: ["source-001", "source-002"] },
      mediaSources,
    ),
    "partially_verified",
  );
});

test("多項主張全部核實時，整體才是 verified", () => {
  const claims = [
    claim,
    { ...claim, id: "claim-002" },
  ];

  assert.equal(
    getClaimsVerificationStatus(claims, [officialSource]),
    "verified",
  );
});

test("多項主張全部未核實時，整體是 unverified", () => {
  const claims = [
    claim,
    { ...claim, id: "claim-002", sourceRefs: [] },
  ];

  assert.equal(
    getClaimsVerificationStatus(claims, []),
    "unverified",
  );
});

test("已核實與未核實主張混合時，整體只能部分核實", () => {
  const claims = [
    claim,
    { ...claim, id: "claim-002", sourceRefs: [] },
  ];

  assert.equal(
    getClaimsVerificationStatus(claims, [officialSource]),
    "partially_verified",
  );
});

test("空 claims 不得被視為已核實", () => {
  assert.equal(
    getClaimsVerificationStatus([], [officialSource]),
    "unverified",
  );
});
