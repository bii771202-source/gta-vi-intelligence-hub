import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("Inbox 去重、中文檔名與損壞檔案隔離", async () => {
  const repo = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gta-inbox-"));

  try {
    fs.cpSync(path.join(repo, "data"), path.join(tmp, "data"), {
      recursive: true,
    });

    process.chdir(tmp);

    const { findDuplicate, saveToInbox } = await import("../scripts/lib.ts");

    assert.match(
      findDuplicate(
        "https://www.rockstargames.com/VI",
        "Grand Theft Auto VI - Rockstar Games",
      ) ?? "",
      /character-jason/,
    );

    const item = {
      url: "https://example.com/gta-vi-test",
      titleOriginal: "GTA 六代測試情報",
      language: "zh-TW",
      publishedAt: null,
      retrievedAt: "2026-12-15",
      sourceId: "test",
    };

    const savedPath = saveToInbox(item);
    assert.equal(findDuplicate(item.url, item.titleOriginal, path.basename(savedPath)), null);
    assert.ok(fs.existsSync(path.join(tmp, savedPath)));
    assert.match(path.basename(savedPath), /^2026-12-15-gta\.json$/);

    assert.match(
      findDuplicate(item.url, item.titleOriginal) ?? "",
      /inbox/,
    );

    const secondPath = saveToInbox(item);
    assert.match(findDuplicate(item.url, item.titleOriginal, path.basename(savedPath)) ?? "", /inbox/);
    assert.match(path.basename(secondPath), /-2\.json$/);

    fs.writeFileSync(
      path.join(tmp, "data/inbox/corrupt.json"),
      "{ invalid json",
    );

    assert.doesNotThrow(() =>
      findDuplicate("https://example.com/another", "另一筆測試情報"),
    );
  } finally {
    process.chdir(repo);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
