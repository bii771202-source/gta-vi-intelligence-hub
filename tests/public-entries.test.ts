import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("getPublicEntries applies only the meaningful spatial information rule", async () => {
  const repo = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gta-public-entries-"));

  try {
    fs.cpSync(path.join(repo, "data"), path.join(tmp, "data"), { recursive: true });

    const edit = (dir: string, id: string, change: (value: Record<string, unknown>) => void) => {
      const file = path.join(tmp, `data/${dir}/${id}.json`);
      const value = JSON.parse(fs.readFileSync(file, "utf8"));
      change(value as Record<string, unknown>);
      fs.writeFileSync(file, JSON.stringify(value, null, 2));
    };
    edit("entries", "character-jason", (entry) => Object.assign(entry, {
      locations: ["Synthetic test location"], credibility: "X", verificationStatus: "pending",
      expired: { note: "test" }, category: "main-missions", chapter: "Test chapter",
      spatialEvidence: [{ field: "locations", value: "Synthetic test location", sourceRef: "test-jason-source" }],
    }));
    edit("entries", "character-lucia", (entry) => {
      Object.assign(entry, {
        locations: undefined, mapInfo: { label: "Synthetic test map" }, category: "side-missions", chapter: "Test chapter",
        spatialEvidence: [{ field: "mapInfo", value: "Synthetic test map", sourceRef: "test-lucia-source" }],
      });
      delete entry.credibility;
      delete entry.credibilityReason;
      delete entry.verificationStatus;
    });
    edit("entries", "tip-focus-mode", (entry) => {
      Object.assign(entry, { locations: ["  "], mapInfo: { coordinates: [] } });
      delete entry.spatialEvidence;
    });
    for (const id of ["character-jason", "character-lucia", "tip-focus-mode"]) {
      edit("raw", id, (raw) => {
        const sources = raw.sources as { readStatus?: string }[];
        if (id === "character-jason") (sources[0] as Record<string, unknown>).sourceRef = "test-jason-source";
        if (id === "character-lucia") (sources[0] as Record<string, unknown>).sourceRef = "test-lucia-source";
        sources[0]!.readStatus = "inaccessible";
      });
    }

    process.chdir(tmp);
    // data.ts captures cwd at import time, so import only after switching to the isolated copy.
    const { getEntries, getPublicEntries } = await import("../src/lib/data.ts");
    const allEntries = getEntries();
    const publicEntries = getPublicEntries();

    assert.equal(allEntries.find((item) => item.id === "character-jason")?.credibility, "X");
    assert.ok(publicEntries.some((item) => item.id === "character-jason"), "locations qualifies even with X/pending/expired metadata");
    assert.ok(publicEntries.some((item) => item.id === "character-lucia"), "mapInfo alone qualifies without a grade");
    assert.ok(!publicEntries.some((item) => item.id === "tip-focus-mode"), "blank or empty values do not qualify");
    assert.ok(publicEntries.every((item) => item.locations || item.mapInfo), "public entries must have spatial information");
    const allIds = new Set(allEntries.map((item) => item.id));
    assert.ok(publicEntries.every((item) => allIds.has(item.id)));
  } finally {
    process.chdir(repo);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
