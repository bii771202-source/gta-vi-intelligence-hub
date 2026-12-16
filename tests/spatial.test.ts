import assert from "node:assert/strict";
import { test } from "node:test";
import { hasPublishableSpatialInformation, spatialDetails, spatialInfoText } from "../src/lib/spatial.ts";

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
    { label: "地點", value: "Port Gellhorn" },
    { label: "地圖資訊", value: "marker: North" },
  ]);
});
