import assert from "node:assert/strict";
import { test } from "node:test";
import { publishBlocker } from "../src/lib/publish.ts";

test("只發布已查證或部分核實、且未過期的 S 到 C 級資料", () => {
  assert.equal(publishBlocker({ credibility: "C", verificationStatus: "partially_verified" }), null);
  assert.ok(publishBlocker({ credibility: "D", verificationStatus: "partially_verified" }));
  assert.ok(publishBlocker({ credibility: "X", verificationStatus: "verified" }));
  assert.ok(publishBlocker({ credibility: "S", verificationStatus: "verified", expired: { note: "x" } }));
  assert.ok(publishBlocker({ credibility: "C", verificationStatus: "pending" }));
  assert.ok(publishBlocker({ credibility: "C" }));
});
