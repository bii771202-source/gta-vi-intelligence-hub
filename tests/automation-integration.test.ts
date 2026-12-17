import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { syncMuse } from "../scripts/muse-sync.ts";
import { release, approvedChanges, verifyPages } from "../scripts/pages-release.ts";
import { getPublicEntries } from "../src/lib/data.ts";

function fixture(t: TestContext) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "local-integration-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(path.join(root, ".automation/muse/exports"), { recursive: true });
  return root;
}

test("Muse 增量匯入，保留時間戳、原始資料、文字證據與舊版本，中斷後續傳", async t => {
  const root = fixture(t);
  const dir = path.join(root, ".automation/muse");
  const file = path.join(dir, "exports/a.json");
  const quote = "The town of QA Harbor is on the map.";
  const video = { video_id: "7", title: "Not frame evidence", url: "https://example.org/watch?utm_source=a", subtitles: "WEBVTT\n\n00:01.000 --> 00:03.000\n" + quote, chapters: [{ timestamp: 1, title: "Intro" }], has_verifiable_screenshot: true };
  const items = [{ url: "https://example.org/post", id: 2, description: "post" }];
  fs.writeFileSync(file, JSON.stringify({ items, videos: [video] }));
  const failed = await syncMuse(root, async () => { throw Error("offline"); });
  assert.equal(failed.imported, 1);
  assert.equal(failed.lastSuccess, null);
  const generate = async () => ({ translations: { "QA Harbor": "測試港" }, spatialCandidates: [{ field: "locations", value: "QA Harbor", evidenceQuote: "QA Harbor" }, { field: "locations", value: "Ghost", evidenceQuote: "town of Ghost" }] });
  const resumed = await syncMuse(root, generate);
  assert.equal(resumed.imported, 1);
  assert.equal(resumed.skipped, 1);
  assert.ok(resumed.lastSuccess);
  assert.equal((await syncMuse(root, generate)).imported, 0);
  const store = path.join(dir, "quarantine");
  const row = fs.readdirSync(store).map(f => JSON.parse(fs.readFileSync(path.join(store, f), "utf8"))).find(r => r.video);
  assert.equal(row.video.rejected.length, 1);
  assert.equal(row.video.evidence[0].evidenceQuote, quote);
  assert.equal(row.video.visualAnalysis, "unavailable");
  assert.equal(row.video.evidence[0].translationZh, "測試港");
  assert.equal(row.video.evidence[0].references[0].timestamp, "00:01.000 --> 00:03.000");
  assert.equal(row.url, "https://example.org/watch");
  assert.deepEqual(row.metadata, video);
  fs.writeFileSync(file, JSON.stringify({ videos: [{ ...video, description: "updated" }] }));
  assert.equal((await syncMuse(root, generate)).imported, 1);
  assert.equal(fs.readdirSync(store).length, 3);
  assert.equal(fs.existsSync(path.join(root, "data")), false);
});

test("遠端寫入預設關閉，模擬無變更、未核准修改、分歧、建置失敗、推送與部署回讀", async t => {
  const root = fixture(t);
  const calls: string[] = [];
  const head = "a".repeat(40), sha = "b".repeat(40);
  let current = head, remote = sha, status = "", fail = true;
  const id = "intake-fixture";
  const publicIds = () => [...getPublicEntries().map(e => e.id), id];
  const files = ["ai", "entries", "raw"].map(dir => "data/" + dir + "/" + id + ".json");
  const content = JSON.stringify({ id });
  const plan = { head, files: Object.fromEntries(files.map(file => [file, createHash("sha256").update(content).digest("hex")])) };
  const run = async (name: string, args: string[]) => {
    calls.push([name, ...args].join(" "));
    if (name === "npm") {
      if (fail) throw Error("build failed");
      return "";
    }
    switch (args[0]) {
      case "ls-files": return "";
      case "status": return status;
      case "branch": return "main";
      case "rev-parse": return args[1] === "HEAD^" ? head : current;
      case "ls-remote": return remote + " refs/heads/main";
      case "remote": return "https://github.com/bii771202-source/gta-vi-intelligence-hub.git";
      case "commit": current = sha; status = ""; return "";
      case "diff": return files.join("\n");
      case "show": return content;
      case "add": case "push": return "";
      default: throw Error("unexpected operation");
    }
  };
  assert.equal((await release(root, run)).state, "disabled");
  assert.equal(calls.length, 0);
  fs.writeFileSync(path.join(root, ".automation/release.json"), JSON.stringify({ enabled: true, policy: "validated-intake-v1", root }));
  assert.equal((await release(root, run)).state, "unchanged");
  for (const other of ["?? data/inbox/new.json", " M scripts/lib.ts", "A  .env", "?? backups/x", "?? data/muse/export.json"]) {
    assert.throws(() => approvedChanges(root, other + "\0", plan));
  }
  for (const file of files) {
    fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    fs.writeFileSync(path.join(root, file), content);
  }
  status = files.map(file => "?? " + file + "\0").join("");
  await assert.rejects(release(root, run), /雜湊/);
  fs.writeFileSync(path.join(root, ".automation/batch.json"), JSON.stringify(plan));
  await assert.rejects(release(root, run), /基準/);
  remote = head;
  await assert.rejects(release(root, run), /build failed/);
  assert.ok(!calls.some(c => c.startsWith("git add")));
  fail = false;
  const site = "https://bii771202-source.github.io/gta-vi-intelligence-hub";
  const urls = [site + "/", ...publicIds().map(i => site + "/intel/" + i + "/")].sort();
  const xml = "<urlset>" + urls.map(u => "<loc>" + u + "</loc>").join("") + "</urlset>";
  fs.mkdirSync(path.join(root, "out"));
  fs.writeFileSync(path.join(root, "out/sitemap.xml"), xml);
  assert.equal((await release(root, run, undefined, publicIds)).state, "submitted");
  assert.deepEqual(calls.filter(c => c.startsWith("git push")), ["git push --no-follow-tags origin " + sha + ":refs/heads/main"]);
  const request = async (url: string) => {
    if (url.includes("/version.json?")) return JSON.stringify({ sha });
    if (url.startsWith("https://api.github.com/")) return JSON.stringify({ workflow_runs: [{ head_sha: sha, status: "completed", conclusion: "success" }] });
    if (url.includes("/intel/") && !urls.includes(url)) return "";
    if (url.endsWith("sitemap.xml")) return xml;
    if (url.endsWith(".css") || url.endsWith(".js")) return "asset";
    return '<h1>' + id + '</h1><link href="/gta-vi-intelligence-hub/_next/a.css"><script src="/gta-vi-intelligence-hub/_next/a.js"></script>';
  };
  const pending = JSON.parse(fs.readFileSync(path.join(root, ".automation/pages.pending.json"), "utf8"));
  await assert.rejects(release(root, run, async () => JSON.stringify({
    workflow_runs: [{ head_sha: sha, status: "completed", conclusion: "failure" }]
  })), /部署失敗/);
  await assert.rejects(verifyPages({ ...pending, excluded: ["private"] },
    async url => url.endsWith("/intel/private/") ? "<h1>private</h1>" : request(url)), /隔離頁/);
  await assert.rejects(verifyPages(pending, async url => (await request(url)).replace("/gta-vi-intelligence-hub/_next/a.css", "/a.css")), /basePath/);
  assert.equal((await release(root, run, request)).state, "verified");
});

test("畫面只接受有地圖標示及區域的 OCR 結果，保留時間戳及影格雜湊", async t => {
  const { interpretMap, scanFrames } = await import("../scripts/frame-ocr.ts");
  const lines = ["MAP", "REGION: Vice City", "MARKER: Ocean Beach"].map(text => ({ text, confidence: 1, centerX: 0.5, centerY: 0.5 }));
  assert.equal(interpretMap(lines.slice(1)), null);
  assert.equal(interpretMap(lines.slice(0, 2)), null);
  const root = fixture(t);
  const dir = path.join(root, ".automation/muse/frames");
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, "demo--45.png"), "synthetic");
  const adapter = { analyze: async () => interpretMap(lines) };
  assert.equal((await scanFrames(root, adapter)).recognized, 1);
  assert.equal((await scanFrames(root, adapter)).recognized, 0);
  const out = path.join(dir, "../frame-quarantine");
  const row = JSON.parse(fs.readFileSync(path.join(out, fs.readdirSync(out)[0]), "utf8"));
  assert.equal(row.timestampMs, 45);
  assert.equal(row.frameHash, createHash("sha256").update("synthetic").digest("hex"));
  assert.equal(row.regionZh, "罪惡市");
  assert.equal(row.disposition, "quarantined");
});

test("同片多影格合併保留 OCR 原文，字幕依影格時間關聯", async t => {
  const { interpretMap, scanFrames } = await import("../scripts/frame-ocr.ts");
  const root = fixture(t);
  const dir = path.join(root, ".automation/muse");
  const lines = ["MAP", "REGION: V1ce City", "Marker: 0cean Beach"].map(text => ({ text, confidence: 1, centerX: 0.2, centerY: 0.3 }));
  const result = interpretMap(lines)!;
  assert.equal(result.approximateRegion, "Vice City");
  assert.equal(result.visibleMapLabel, "Ocean Beach");
  assert.match(result.spatial[0].evidenceQuote, /V1ce City/);
  assert.equal(interpretMap([...lines, lines[1]]), null);
  assert.equal(interpretMap(lines.map(l => ({ ...l, text: l.text.replace("0cean Beach", "Jason") }))), null);
  fs.writeFileSync(path.join(dir, "exports/video.json"), JSON.stringify({ videos: [{ video_id: "clip", subtitles: "00:01.000 --> 00:02.000\nMarker in Vice City." }] }));
  await syncMuse(root, async () => ({ spatialCandidates: [] }));
  fs.mkdirSync(path.join(dir, "frames"));
  for (const n of [1250, 2500]) fs.writeFileSync(path.join(dir, "frames/clip--" + n + ".png"), String(n));
  await scanFrames(root, { analyze: async () => result });
  const { groups } = JSON.parse(fs.readFileSync(path.join(dir, "frame-groups.json"), "utf8"));
  assert.equal(groups.length, 1);
  assert.equal(groups[0].frames.length, 2);
  assert.equal(groups[0].frames[0].captions[0].text, "Marker in Vice City.");
  assert.equal(groups[0].frames[1].captions.length, 0);
});
