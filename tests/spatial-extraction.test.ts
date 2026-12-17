import assert from "node:assert/strict";
import test from "node:test";
import { validateSpatialCandidates } from "../scripts/spatial-extraction.ts";

test("空間候選須由含地理語境的原文引句逐字支持", () => {
  const quote = "The town of QA Harbor-71 is located in Testland-92.";
  assert.deepEqual(validateSpatialCandidates([
    { field: "locations", value: "QA Harbor-71", evidenceQuote: quote },
    { field: "locations", value: "Testland-92", evidenceQuote: quote },
  ], `Lead. ${quote} Tail.`).map(({ value }) => value), ["QA Harbor-71", "Testland-92"]);
});

test("空間候選拒絕不在原文、只有人物提及或缺少地圖標示語境的資料", () => {
  assert.throws(() => validateSpatialCandidates([
    { field: "locations", value: "Vice City", evidenceQuote: "Vice City is the setting of GTA VI." },
  ], "Only this article text exists."), /引句不在原文/);
  assert.throws(() => validateSpatialCandidates([
    { field: "locations", value: "Jason", evidenceQuote: "Jason is a character in GTA VI." },
  ], "Jason is a character in GTA VI."), /明確地理語境/);
  assert.throws(() => validateSpatialCandidates([
    { field: "mapInfo", value: "Vice City", evidenceQuote: "Vice City is a city in Leonida." },
  ], "Vice City is a city in Leonida."), /未提及地圖標示/);
});

test("原文明確提到地圖標記時可擷取 mapInfo", () => {
  const quote = "The map marker reads QA Harbor-71.";
  assert.deepEqual(validateSpatialCandidates([
    { field: "mapInfo", value: quote, evidenceQuote: quote },
  ], quote), [{ field: "mapInfo", value: quote, evidenceQuote: quote }]);
});
