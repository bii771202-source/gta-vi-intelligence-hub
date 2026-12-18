import assert from "node:assert/strict";
import { test } from "node:test";
import { getEntries, getPublicEntries } from "../src/lib/data.ts";
import { hasPublishableSpatialInformation, locationTranslationProblems, spatialDetails, spatialEvidenceProblems, spatialInfoText } from "../src/lib/spatial.ts";

test("spatial info requires meaningful content, including nested values", () => {
  for (const value of [undefined, null, "", "  \n", [], {}, [" ", null], { coordinates: [] }, false]) {
    assert.equal(spatialInfoText(value), "");
  }
  assert.equal(spatialInfoText({ region: " Leonida ", empty: [], nested: { landmark: "Port Gellhorn" } }), "region: Leonida；nested: landmark: Port Gellhorn");
  assert.equal(spatialInfoText(0), "0");
});

test("either locations or mapInfo qualifies and details expose both populated fields", () => {
  assert.equal(hasPublishableSpatialInformation({ locations: "Region" }), true);
  assert.equal(hasPublishableSpatialInformation({ mapInfo: { label: "Map reference" } }), true);
  assert.equal(hasPublishableSpatialInformation({ locations: " ", mapInfo: {} }), false);
  assert.deepEqual(spatialDetails({ locations: "Port Gellhorn", mapInfo: { marker: "North" } }), [
    { label: "地點", value: "Port Gellhorn（蓋爾霍恩港）", sources: [] },
    { label: "地圖資訊", value: "marker: North", sources: [] },
  ]);
  const sourced = spatialDetails({
    locations: "Vice City",
    spatialEvidence: [{ field: "locations", value: "Vice City", sourceRef: "source-city" }],
    sources: [{ sourceRef: "source-city", sourceName: "Rockstar", titleOriginal: "World page", url: "https://example.com/world" }],
  });
  assert.equal(sourced[0]?.sources[0]?.sourceName, "Rockstar");
});

test("編輯者地點翻譯同時顯示英文與繁中，地堡保留描述性質", () => {
  const detail = spatialDetails({
    locations: ["Vice City", "Presidential Bunker"],
    locationTranslations: [
      { original: "Vice City", traditionalChinese: "罪惡市", kind: "proper_name", spatialValue: "Vice City" },
      { original: "The President’s Secret Bunker", traditionalChinese: "總統秘密地堡", kind: "location_description", spatialValue: "Presidential Bunker" },
    ],
  })[0]!;
  assert.match(detail.value, /Vice City（罪惡市）/);
  assert.match(detail.value, /The President’s Secret Bunker（總統秘密地堡；地點描述，非正式地名）/);
});

test("地點翻譯不能引入 locations 中不存在的地點", () => {
  assert.deepEqual(locationTranslationProblems({
    locations: ["Leonida"],
    locationTranslations: [{ original: "Invented region", traditionalChinese: "虛構地區", kind: "proper_name", spatialValue: "Invented region" }],
  }), ["地點翻譯「Invented region」未對應既有 locations 值「Invented region」"]);
});

test("every spatial value needs a matching direct sourceRef, regardless of source readability", () => {
  const item = {
    locations: ["Leonida Keys", "Vice City"],
    spatialEvidence: [
      { field: "locations" as const, value: "Leonida Keys", sourceRef: "source-keys" },
      { field: "locations" as const, value: "Vice City", sourceRef: "source-city" },
    ],
  };
  const sources = [
    { sourceRef: "source-keys", readStatus: "inaccessible" },
    { sourceRef: "source-city", readStatus: "full_content" },
  ];
  assert.deepEqual(spatialEvidenceProblems(item, sources), []);
  assert.match(spatialEvidenceProblems({ locations: ["Leonida Keys"] }, sources).join(" "), /缺少有效的直接來源參照/);
  assert.match(spatialEvidenceProblems(item, [{ sourceRef: "source-keys", relation: "warning" }, sources[1]!]).join(" "), /不是直接來源/);
  assert.match(spatialEvidenceProblems({
    mapInfo: { marker: "Ammu-Nation" },
    spatialEvidence: [{ field: "mapInfo", value: "wrong value", sourceRef: "source-keys" }],
  }, sources).join(" "), /mapInfo 值.*缺少有效的直接來源參照/);
});

test("all existing spatial metadata has source support and enters the shared public set", () => {
  const entries = getEntries();
  const spatialEntries = entries.filter((entry) => hasPublishableSpatialInformation(entry));
  assert.deepEqual(spatialEntries.filter(entry => !entry.id.startsWith("intake-")).map((entry) => entry.id).sort(), [
    "character-jason",
    "character-lucia",
    "location-leonida",
    "location-vice-city",
    "money-sunken-treasure",
    "presidential-bunker-easter-egg",
    "tip-stash-cash",
    "weapon-suppressor",
  ]);
  for (const entry of spatialEntries) {
    assert.deepEqual(spatialEvidenceProblems(entry, entry.raw.sources), [], entry.id);
  }
  const publicIds = new Set(getPublicEntries().map((entry) => entry.id));
  assert.ok(spatialEntries.every((entry) => publicIds.has(entry.id)));
});

test("only source-supported spatial wording is stored for Jason and gameplay-only tips", () => {
  const entries = getEntries();
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const jason = byId.get("character-jason");
  assert.equal(jason?.locations, "the Keys");
  assert.deepEqual(spatialEvidenceProblems(jason!, jason!.raw.sources), []);

  for (const id of ["tip-focus-mode", "tip-lower-heat"]) {
    const entry = byId.get(id)!;
    assert.equal(hasPublishableSpatialInformation(entry), false, `${id} has no verified map location or map marking`);
  }
  const publicIds = new Set(getPublicEntries().map((entry) => entry.id));
  assert.equal(publicIds.has("tip-focus-mode"), false);
  assert.equal(publicIds.has("tip-lower-heat"), false);
});

test("地名使用本站詞表，別名可搜尋，未確認名稱仍保留", async () => {
  const { places } = await import("../src/lib/places.ts");
  const { searchDocs } = await import("../src/lib/search.ts");
  const { definedPlaces } = await import("../scripts/spatial-extraction.ts");
  const docs = places.map(([name]) => ({ id: name, titleZh: "", titleOriginal: "", category: "locations" as const, tags: [], summaryZh: spatialDetails({ locations: name })[0].value }));
  for (const [name, ...aliases] of places) {
    for (const query of [name, ...aliases]) assert.ok(searchDocs(docs, query).some(d => d.id === name));
  }
  assert.match(spatialDetails({ locations: "Unknown Point" })[0].value, /待確認/);
  assert.deepEqual(definedPlaces("Jason starts a mission called Vice City."), []);
  assert.deepEqual(definedPlaces("The item is a Port Gellhorn postcard."), []);
  assert.equal(definedPlaces("Port Gellhorn — city in a coastal region.")[0].value, "Port Gellhorn");
});

test("segment selection restores the source spelling and only the original quote", async () => {
  const {evidenceSegments,groundAnalysis,groundedNames}=await import("../scripts/spatial-extraction.ts");
  const content="Vice City, Baby!\nTravel across the state of Leonida.";
  const segments=evidenceSegments(content);
  assert.deepEqual(groundedNames(segments),[{field:"locations",value:"Leonida",segment:1}]);
  const output=await groundAnalysis(content,segments,async feedback=>({
    spatialCandidates:[{field:"locations",value:"雷歐奈達州",segment:feedback?1:0}]
  }));
  assert.deepEqual(output.spatialCandidates,[{field:"locations",value:"Leonida",evidenceQuote:segments[1]}]);
});

test("a fabricated quote or mismatched segment gets only one correction",async()=>{
  const {groundAnalysis}=await import("../scripts/spatial-extraction.ts");
  const line="A chapter title";
  let calls=0;
  await assert.rejects(groundAnalysis(line,[line],async feedback=>{
    calls++;
    return {spatialCandidates:[{field:"locations",value:"Vice City",segment:0,
      ...(feedback?{}:{evidenceQuote:"In Vice City"})}]};
  }),/證據引句/);
  assert.equal(calls,2);
});
