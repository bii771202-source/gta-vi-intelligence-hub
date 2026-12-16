import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { inferContentNature, moveFileExclusive, plainUrl, quarantineFileExclusive } from "../scripts/ollama-intake-core.ts";

test("Markdown 包裝網址會正規化，原始網址保持不變", () => {
  assert.equal(plainUrl("[文章](https://mmoculture.com/article)"), "https://mmoculture.com/article");
  assert.equal(plainUrl("https://gamerant.com/article"), "https://gamerant.com/article");
});

test("有 rumor 主張時整筆情報採 rumor", () => {
  assert.equal(inferContentNature([
    { contentNature: "factual_claim" },
    { contentNature: "community_speculation" },
    { contentNature: "rumor" },
  ]), "rumor");
});

test("沒有 rumor 但有社群推測時採 community_speculation", () => {
  assert.equal(inferContentNature([
    { contentNature: "factual_claim" },
    { contentNature: "community_speculation" },
  ]), "community_speculation");
});

test("全部為事實主張時採 factual_claim", () => {
  assert.equal(inferContentNature([
    { contentNature: "factual_claim" },
    { contentNature: "factual_claim" },
  ]), "factual_claim");
});


test("processed 同名目的檔存在時拒絕覆蓋 Inbox 與目的檔", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ollama-intake-collision-"));
  try {
    const source = path.join(dir, "inbox.json");
    const destination = path.join(dir, "processed.json");
    fs.writeFileSync(source, "inbox-original");
    fs.writeFileSync(destination, "processed-original");

    assert.throws(() => moveFileExclusive(source, destination), { code: "EEXIST" });
    assert.equal(fs.readFileSync(source, "utf8"), "inbox-original");
    assert.equal(fs.readFileSync(destination, "utf8"), "processed-original");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("隔離時同名 JSON 與原因檔都不覆蓋，改用下一個編號", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ollama-quarantine-collision-"));
  try {
    const source = path.join(dir, "inbox.json");
    const destination = path.join(dir, "quarantine.json");
    fs.writeFileSync(source, "new-inbox");
    fs.writeFileSync(destination, "old-quarantine");
    fs.writeFileSync(`${destination}.reason.txt`, "old-reason");

    const actual = quarantineFileExclusive(source, destination, "new-reason");

    assert.equal(actual, path.join(dir, "quarantine-1.json"));
    assert.equal(fs.readFileSync(destination, "utf8"), "old-quarantine");
    assert.equal(fs.readFileSync(`${destination}.reason.txt`, "utf8"), "old-reason");
    assert.equal(fs.readFileSync(actual, "utf8"), "new-inbox");
    assert.equal(fs.readFileSync(`${actual}.reason.txt`, "utf8"), "new-reason\n");
    assert.equal(fs.existsSync(source), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("隔離時只有原因檔撞名也會改用下一個編號", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ollama-quarantine-reason-"));
  try {
    const source = path.join(dir, "inbox.json");
    const destination = path.join(dir, "quarantine.json");
    fs.writeFileSync(source, "new-inbox");
    fs.writeFileSync(`${destination}.reason.txt`, "old-reason");

    const actual = quarantineFileExclusive(source, destination, "new-reason");

    assert.equal(actual, path.join(dir, "quarantine-1.json"));
    assert.equal(fs.readFileSync(`${destination}.reason.txt`, "utf8"), "old-reason");
    assert.equal(fs.readFileSync(`${actual}.reason.txt`, "utf8"), "new-reason\n");
    assert.equal(fs.existsSync(source), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("processed 目的檔不存在時安全移動 Inbox 檔案", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "ollama-intake-move-"));
  try {
    const source = path.join(dir, "inbox.json");
    const destination = path.join(dir, "processed.json");
    fs.writeFileSync(source, "inbox-content");

    moveFileExclusive(source, destination);

    assert.equal(fs.existsSync(source), false);
    assert.equal(fs.readFileSync(destination, "utf8"), "inbox-content");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
