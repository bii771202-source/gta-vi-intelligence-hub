import assert from "node:assert/strict";
import { test } from "node:test";
import { hasPublishableSpatialInformation } from "../src/lib/spatial.ts";
import { publishBlocker } from "../src/lib/publish.ts";

test("locations 或 mapInfo 任一有實際資訊即可發布，其他欄位不作門檻", () => {
  const restrictiveMetadata = {
    credibility: "X",
    verificationStatus: "pending",
    expired: { note: "測試資料已標示過期" },
    category: "main-missions",
    chapter: "未經來源支持的測試章節",
    chapterSourceIds: [],
    steps: [],
    sources: [{ readStatus: "inaccessible" }],
    testRecords: [],
    humanReviewed: false,
  };

  assert.equal(
    publishBlocker({ ...restrictiveMetadata, locations: ["Test fixture location"] }),
    null,
  );
  assert.equal(
    publishBlocker({ ...restrictiveMetadata, mapInfo: { region: "Test fixture region" } }),
    null,
  );
  assert.equal(
    publishBlocker({ ...restrictiveMetadata, mapInfo: { label: "Synthetic test map reference" } }),
    null,
  );
  assert.equal(
    publishBlocker({ ...restrictiveMetadata, locations: "Test fixture location", mapInfo: " " }),
    null,
  );
});

test("credibility 缺漏也不阻擋具備空間資訊的資料", () => {
  assert.equal(publishBlocker({ mapInfo: { label: "Test fixture" } }), null);
});

test("兩欄都缺漏、空白或只有空容器時排除", () => {
  const emptyValues: unknown[] = [
    undefined,
    null,
    "",
    " \n\t ",
    [],
    {},
    [" ", null, false, {}],
    { name: " ", coordinates: [] },
    false,
  ];

  for (const value of emptyValues) {
    assert.equal(hasPublishableSpatialInformation({ locations: value, mapInfo: value }), false);
    assert.ok(publishBlocker({ locations: value, mapInfo: value }), `expected empty value to block: ${String(value)}`);
  }
  assert.ok(publishBlocker({}));
});

test("沒有 locations 或 mapInfo 的一般情報一律不進入公開清單", () => {
  const verifiedWithoutSpatialInfo = {
    locations: undefined,
    mapInfo: undefined,
    credibility: "S",
    verificationStatus: "verified",
    sources: [{ readStatus: "full_content" }],
  };
  assert.ok(publishBlocker(verifiedWithoutSpatialInfo));
});
