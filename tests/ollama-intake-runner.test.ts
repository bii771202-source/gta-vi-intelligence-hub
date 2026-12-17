import { recorder, batchFile } from "../scripts/intake-policy.ts";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";

import type { Source } from "../src/lib/types.ts";
import type { ArticleContent } from "../scripts/article.ts";
import type { InboxItem } from "../scripts/lib.ts";
import { buildSiteDocs } from "../src/lib/siteIndex.ts";
import { searchDocs } from "../src/lib/search.ts";
import { getEntries } from "../src/lib/data.ts";
import { publishBlocker } from "../src/lib/publish.ts";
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
  spatialCandidates?: unknown;
  articleContent?: string;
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
    content: options.articleContent ?? `${"The town of Port Gellhorn is located in Leonida. "}${"GTA VI article content. ".repeat(
      options.articleLength === undefined ? 30 : options.articleLength,
    )}`,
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
        spatialCandidates: options.spatialCandidates ?? [{
          field: "locations",
          value: "Port Gellhorn",
          evidenceQuote: "The town of Port Gellhorn is located in Leonida.",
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

test("端到端：逐字來源地點進入 metadata、符合發布規則並可搜尋", async () => {
  const quote = "The town of Port Gellhorn is located in Leonida.";
  const f = fixture({
    articleContent: `${quote} ${"GTA VI source-backed article text. ".repeat(30)}`,
    spatialCandidates: [{ field: "locations", value: "Port Gellhorn", evidenceQuote: quote }],
  });
  try {
    const root = fs.realpathSync(f.root);
    fs.mkdirSync(path.join(root, ".automation"));
    fs.writeFileSync(path.join(root, ".automation/release.json"), JSON.stringify({ enabled: true, policy: "validated-intake-v1", root }));
    const record = recorder(root, () => "a".repeat(40))!;
    f.dependencies.recordBatch = (id, rows) => record(id, rows.map(([file, value]) => [fs.realpathSync(file), value]));
    const [result] = await runOllamaIntake(f.dependencies);
    assert.equal(result?.status, "processed");
    const id = result!.id!;
    const batch = JSON.parse(fs.readFileSync(batchFile(root), "utf8"));
    assert.equal(batch.head, "a".repeat(40));
    assert.equal(Object.keys(batch.files).length, 3);
    for (const [name, digest] of Object.entries(batch.files)) {
      assert.equal(createHash("sha256").update(fs.readFileSync(path.join(root, name))).digest("hex"), digest);
    }
    const meta = JSON.parse(fs.readFileSync(path.join(f.root, "data/entries", `${id}.json`), "utf8"));
    const ai = JSON.parse(fs.readFileSync(path.join(f.root, "data/ai", `${id}.json`), "utf8"));
    const raw = JSON.parse(fs.readFileSync(path.join(f.root, "data/raw", `${id}.json`), "utf8"));
    assert.deepEqual(meta.locations, ["Port Gellhorn"]);
    assert.equal(meta.spatialEvidence[0].sourceRef, raw.sources[0].sourceRef);
    assert.equal(meta.spatialEvidence[0].evidenceQuote, quote);
    assert.equal(publishBlocker(meta), null);

    const base = getEntries()[0]!;
    const source = { ...base.sources[0]!, ...raw.sources[0], sourceName: "MMO Culture" };
    const endToEndEntry = {
      ...base,
      ...meta,
      id,
      titleZh: ai.titleZh,
      summaryZh: ai.summaryZh,
      sources: [source],
      raw,
      ai,
    };
    const docs = buildSiteDocs([endToEndEntry], []).filter((doc) => doc.type === "intel");
    assert.equal(docs.length, 1);
    assert.equal(searchDocs(docs, "Port Gellhorn")[0]?.id, id);
  } finally {
    f.cleanup();
  }
});

test("無有效空間資訊不發布；虛構引句會被隔離", async () => {
  const noSpatial = fixture({ spatialCandidates: [] });
  try {
    const [result] = await runOllamaIntake(noSpatial.dependencies);
    assert.equal(result?.status, "quarantined");
    assert.match(result?.reason ?? "", /沒有可驗證的 locations 或 mapInfo/);
    assert.equal(fs.existsSync(path.join(noSpatial.root, "data/entries")), false);
    assert.ok(fs.existsSync(path.join(noSpatial.quarantine, "item.json")));
  } finally {
    noSpatial.cleanup();
  }

  const fabricated = fixture({
    spatialCandidates: [{
      field: "locations", value: "Vice City", evidenceQuote: "Vice City is the setting of GTA VI.",
    }]
  });
  try {
    const [result] = await runOllamaIntake(fabricated.dependencies);
    assert.equal(result?.status, "quarantined");
    assert.match(result?.reason ?? "", /引句不在原文/);
    assert.equal(fs.existsSync(path.join(fabricated.root, "data/entries")), false);
  } finally {
    fabricated.cleanup();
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
