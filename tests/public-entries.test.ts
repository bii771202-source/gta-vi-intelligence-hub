import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("getPublicEntries 排除不符合公開資格的資料，但 getEntries 保留原始資料", async () => {
  const repo = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gta-public-entries-"));

  try {
    fs.cpSync(
      path.join(repo, "data"),
      path.join(tmp, "data"),
      { recursive: true },
    );

    const targetId = "character-jason";
    const entryPath = path.join(tmp, `data/entries/${targetId}.json`);
    const entry = JSON.parse(fs.readFileSync(entryPath, "utf8"));

    // X 級資料不得公開；只修改暫存副本，不碰正式資料。
    entry.credibility = "X";
    fs.writeFileSync(entryPath, JSON.stringify(entry, null, 2));

    process.chdir(tmp);

    // data.ts 會在載入時決定 ROOT，因此必須先切換工作目錄。
    const { getEntries, getPublicEntries } = await import("../src/lib/data.ts");

    const allEntries = getEntries();
    const publicEntries = getPublicEntries();

    // 原始讀取仍應保留 X 級資料。
    const original = allEntries.find((item) => item.id === targetId);
    assert.ok(original, "getEntries 應保留原始資料");
    assert.equal(original.credibility, "X");

    // 公開清單不得包含 X 級資料。
    assert.ok(
      !publicEntries.some((item) => item.id === targetId),
      "getPublicEntries 不得公開 X 級資料",
    );

    // 公開清單不能因為過濾而變成空清單。
    assert.ok(publicEntries.length > 0, "仍應保留符合資格的公開資料");

    // 公開資料必須是原始資料中的項目。
    const allIds = new Set(allEntries.map((item) => item.id));
    assert.ok(
      publicEntries.every((item) => allIds.has(item.id)),
      "公開資料必須來自 getEntries 的原始資料",
    );
  } finally {
    process.chdir(repo);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
