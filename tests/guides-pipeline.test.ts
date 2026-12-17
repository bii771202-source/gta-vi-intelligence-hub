/** 用暫存目錄跑真正的讀檔流程與驗證腳本，不動 repo 的 data/ 與 content/。 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

test("讀檔流程與驗證腳本：草稿、核准、改稿、無效引用、不可發布情報", async () => {
  const repo = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "gta-guides-"));
  fs.cpSync(path.join(repo, "data"), path.join(tmp, "data"), { recursive: true });
  const guideDir = path.join(tmp, "content", "guides");
  fs.mkdirSync(guideDir, { recursive: true });
  const id = fs.readdirSync(path.join(tmp, "data", "entries"))[0]!.replace(/\.json$/, "");
    const entryFile = path.join(tmp, "data", "entries", `${id}.json`);
    const entryMetadata = JSON.parse(fs.readFileSync(entryFile, "utf8"));
    const sourceRef = "synthetic-guide-test-source";
    fs.writeFileSync(entryFile, JSON.stringify({
      ...entryMetadata,
      locations: ["Synthetic guide test location"],
      spatialEvidence: [{ field: "locations", value: "Synthetic guide test location", sourceRef }],
    }));
    const rawFile = path.join(tmp, "data", "raw", `${id}.json`);
    const raw = JSON.parse(fs.readFileSync(rawFile, "utf8"));
    raw.sources[0].sourceRef = sourceRef;
    fs.writeFileSync(rawFile, JSON.stringify(raw, null, 2));
  const file = (slug: string) => path.join(guideDir, `${slug}.md`);
  const write = (slug: string, ref: string) =>
    fs.writeFileSync(
      file(slug),
      `---\ntitle: ${slug}\nsummary: s\ncategory: tips\nupdatedAt: "2026-01-01"\nrefs: [${ref}]\n---\n內文\n`,
    );
  const validate = () => {
    const run = spawnSync(
      process.execPath,
      [path.join(repo, "node_modules", "tsx", "dist", "cli.mjs"), path.join(repo, "scripts", "validate-data.ts")],
      { cwd: tmp, encoding: "utf8" },
    );
    return { status: run.status, output: run.stdout + run.stderr };
  };

  process.chdir(tmp); // data.ts 在載入時決定根目錄，所以要先切換再 import
  try {
    const { getPublicGuides, guideHash, readGuides } = await import("../src/lib/guides.ts");
    const { getSiteDocs, guidesReferencing } = await import("../src/lib/siteIndex.ts");

    write("draft-guide", id);
    write("ok-guide", id);
    const hash = guideHash(readGuides().find((g) => g.slug === "ok-guide")!);
    const text = fs.readFileSync(file("ok-guide"), "utf8");
    fs.writeFileSync(
      file("ok-guide"),
      text.replace("\n---\n內文", `\napprovedBy: tester\napprovedAt: "2026-01-01"\napprovedHash: "${hash}"\n---\n內文`),
    );

    assert.deepEqual(getPublicGuides().map((g) => g.slug), ["draft-guide", "ok-guide"]);
    assert.ok(getSiteDocs().some((d) => d.id === "draft-guide"));
    // 不傳第二個參數：預設行為必須排除草稿
    assert.deepEqual(guidesReferencing(id).map((g) => g.slug), ["draft-guide", "ok-guide"]);

    const withDraft = validate();
    assert.equal(withDraft.status, 0, withDraft.output);
    assert.match(withDraft.output, /情報驗證通過/);
    assert.match(withDraft.output, /自動公開 2 篇，自動隔離 0 篇/);
    assert.doesNotMatch(withDraft.output, /自動隔離：/);
    assert.match(withDraft.output, /情報與攻略驗證通過/);

    fs.rmSync(file("draft-guide"));
    assert.match(validate().output, /情報與攻略驗證通過/);

    const signed = fs.readFileSync(file("ok-guide"), "utf8");
    fs.appendFileSync(file("ok-guide"), "核准後新增的句子\n");
    assert.doesNotThrow(() => getPublicGuides());
    assert.doesNotThrow(() => guidesReferencing(id));
    assert.equal(validate().status, 0);
    fs.writeFileSync(file("ok-guide"), signed);

    write("broken-guide", "no-such-entry");
    assert.ok(!getPublicGuides().some((g) => g.slug === "broken-guide"));
    assert.doesNotThrow(() => getSiteDocs());
    assert.equal(validate().status, 0);
    fs.rmSync(file("broken-guide"));

    const entry = entryFile;
    const meta = JSON.parse(fs.readFileSync(entry, "utf8"));
    fs.writeFileSync(entry, JSON.stringify({ ...meta, verificationStatus: "pending" }));
    assert.doesNotThrow(() => getSiteDocs());
  } finally {
    process.chdir(repo);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
