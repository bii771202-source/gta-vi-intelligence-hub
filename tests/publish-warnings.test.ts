import { test } from "node:test";
import assert from "node:assert/strict";

import { getPublishWarnings } from "../src/lib/publish.ts";

test("D 級爆料與未核實狀態顯示警示，且不重複", () => {
  assert.deepEqual(
    getPublishWarnings({
      credibility: "D",
      contentNature: "rumor",
      verificationStatus: "unverified",
    }),
    ["未證實爆料", "尚未獲得可靠證實"],
  );
});

test("社群推測與部分核實狀態分別顯示警示", () => {
  assert.deepEqual(
    getPublishWarnings({
      credibility: "C",
      contentNature: "community_speculation",
      verificationStatus: "partially_verified",
    }),
    ["社群推測，非已證實事實", "部分核實，請查看來源"],
  );
});

test("已核實的事實不顯示警示", () => {
  assert.deepEqual(
    getPublishWarnings({
      credibility: "A",
      contentNature: "factual_claim",
      verificationStatus: "verified",
    }),
    [],
  );
});

test("一般未核實事實仍顯示未核實警示", () => {
  assert.deepEqual(
    getPublishWarnings({
      credibility: "C",
      contentNature: "factual_claim",
      verificationStatus: "unverified",
    }),
    ["尚未獲得可靠證實"],
  );
});
