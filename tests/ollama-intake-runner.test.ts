import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import type { Source } from "../src/lib/types.ts";
import type { ArticleContent } from "../scripts/article.ts";
import type { InboxItem } from "../scripts/lib.ts";
import {
  runOllamaIntake,
  type OllamaIntakeDependencies,
} from "../scripts/ollama-intake-runner.ts";

const source: Source = {
  id: "mmoculture",
  name: "MMO Culture",
  kind: "media",
  homepage: "https://mmoculture.com/",
  verificationEligible: false,
};

const today = "2026-12-16";

function fixture(options: {
  articleLength?: number;
  duplicate?: string | null;
  generatedSourceRef?: string;
} = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "ollama-intake-test-"));
  const inbox = path.join(root, "inbox");
  const processed = path.join(inbox, "processed");
  const quarantine = path.join(inbox, "quarantine");
  fs.mkdirSync(inbox, { recursive: true });

  const item: InboxItem = {
    url: "https://mmoculture.com/example-article/",
    titleOriginal: "Example GTA VI article",
    language: "en",
    publishedAt: null,
    retrievedAt: today,
    sourceId: "mmoculture",
  };

  fs.writeFileSync(
    path.join(inbox, "item.json"),
    JSON.stringify(item),
  );

  let fetchCalls = 0;
  let generateCalls = 0;

  const article: ArticleContent = {
    title: "Example GTA VI article",
    content: "GTA VI article content. ".repeat(
      options.articleLength === undefined ? 30 : options.articleLength,
    ),
    url: item.url,
  };

  const dependencies: OllamaIntakeDependencies = {
    root,
    inbox,
    processed,
    quarantine,
    sources: [source],
    findDuplicate: () => options.duplicate ?? null,
    fetchArticle: async () => {
      fetchCalls += 1;
      return article;
    },
    generate: async (_title, _content, sourceRef) => {
      generateCalls += 1;
      return {
        titleZh: "測試標題",
        summaryZh: "根據測試文章整理。",
        category: "tips",
        tags: ["測試"],
        claims: [{
          id: "test-claim",
          text: "測試主張",
          sourceRefs: [options.generatedSourceRef ?? sourceRef],
          contentNature: "factual_claim",
        }],
      };
    },
    today: () => today,
  };

  return {
    root,
    inbox,
    processed,
    quarantine,
    dependencies,
    get fetchCalls() { return fetchCalls; },
    get generateCalls() { return generateCalls; },
    cleanup: () => fs.rmSync(root, { recursive: true, force: true }),
  };
}

test("成功匯入：寫入三份資料並移至 processed", async () => {
  const f = fixture();
  try {
    const results = await runOllamaIntake(f.dependencies);

    assert.equal(results.length, 1);
    assert.equal(results[0]?.status, "processed");
    assert.equal(f.fetchCalls, 1);
    assert.equal(f.generateCalls, 1);

    const id = results[0]?.id;
    assert.ok(id);
    assert.ok(fs.existsSync(path.join(f.root, "data/raw", `${id}.json`)));
    assert.ok(fs.existsSync(path.join(f.root, "data/ai", `${id}.json`)));
    assert.ok(fs.existsSync(path.join(f.root, "data/entries", `${id}.json`)));
    assert.ok(fs.existsSync(path.join(f.processed, "item.json")));
    assert.equal(fs.existsSync(path.join(f.inbox, "item.json")), false);
  } finally {
    f.cleanup();
  }
});

test("重複情報：隔離且不擷取文章或呼叫生成器", async () => {
  const f = fixture({ duplicate: "existing-entry" });
  try {
    const results = await runOllamaIntake(f.dependencies);

    assert.equal(results[0]?.status, "quarantined");
    assert.match(results[0]?.reason ?? "", /重複情報/);
    assert.equal(f.fetchCalls, 0);
    assert.equal(f.generateCalls, 0);
    assert.ok(fs.existsSync(path.join(f.quarantine, "item.json")));
  } finally {
    f.cleanup();
  }
});

test("文章不足 500 字元：隔離且不呼叫生成器", async () => {
  const f = fixture({ articleLength: 2 });
  try {
    const results = await runOllamaIntake(f.dependencies);

    assert.equal(results[0]?.status, "quarantined");
    assert.match(results[0]?.reason ?? "", /不足 500/);
    assert.equal(f.generateCalls, 0);
  } finally {
    f.cleanup();
  }
});

test("生成結果引用錯誤來源：隔離且不寫入資料", async () => {
  const f = fixture({ generatedSourceRef: "unknown-source" });
  try {
    const results = await runOllamaIntake(f.dependencies);

    assert.equal(results[0]?.status, "quarantined");
    assert.match(results[0]?.reason ?? "", /引用了不存在/);
    assert.equal(fs.existsSync(path.join(f.root, "data/raw")), false);
  } finally {
    f.cleanup();
  }
});

test("processed 目的檔已存在：不得覆蓋，原 Inbox 項目隔離", async () => {
  const f = fixture();
  try {
    fs.mkdirSync(f.processed, { recursive: true });
    fs.writeFileSync(path.join(f.processed, "item.json"), "keep-existing");

    const results = await runOllamaIntake(f.dependencies);

    assert.equal(results[0]?.status, "quarantined");
    assert.equal(
      fs.readFileSync(path.join(f.processed, "item.json"), "utf8"),
      "keep-existing",
    );
    assert.ok(fs.existsSync(path.join(f.quarantine, "item.json")));
    for (const dir of ["raw", "ai", "entries"]) {
      const dataDir = path.join(f.root, "data", dir);
      assert.equal(
        fs.existsSync(dataDir)
          ? fs.readdirSync(dataDir).some((name) => name.endsWith(".json"))
          : false,
        false,
      );
    }
  } finally {
    f.cleanup();
  }
});

test("Inbox 不存在：回傳空結果", async () => {
  const f = fixture();
  try {
    fs.rmSync(f.inbox, { recursive: true, force: true });
    assert.deepEqual(await runOllamaIntake(f.dependencies), []);
  } finally {
    f.cleanup();
  }
});
