import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { cachedArticle, discover, parseIndex, permitsIndex } from "../scripts/discovery.ts";
import { scanLocalVideo } from "../scripts/local-video.ts";
import { runLocalAutomation } from "../scripts/automation-runner.ts";

const policy = "User-Agent: *\nAllow: /\nHost: https://gta.guide\nSitemap: https://gta.guide/sitemap.xml";
const origin = "https://gta.guide/gta-6/";
const xml = (urls: string[], date = "2026-01-01") => "<urlset>" + urls.map(u => "<url><loc>" + u + "</loc><lastmod>" + date + "</lastmod></url>").join("") + "</urlset>";
function fixture(t: TestContext) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "discovery-")));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
}
test("索引限於已核准類別，跨站只記錄網域，robots 變化時停止", () => {
  assert.ok(permitsIndex(policy));
  assert.ok(!permitsIndex(policy + "\nDisallow: /gta-6"));
  assert.ok(!permitsIndex(policy + "\nCrawl-delay: 60"));
  const url = origin + "missions/example";
  const parsed = parseIndex(xml([url + "?utm_source=t", url, "https://other.example/a", origin + "news/ads", origin + "guides/gpu-benchmarks", "https://gta.guide/gta-5/locations/a"]));
  assert.deepEqual(parsed.candidates, ["https://other.example"]);
  assert.deepEqual(parsed.items.map(i => i.url), [url]);
  assert.throws(() => parseIndex("<!DOCTYPE x><urlset/>"));
});
test("增量版本、去重、快照、間隔與每輪請求上限", async t => {
  const root = fixture(t);
  let now = 1e9, date = "2026-01-01", waits = 0;
  const urls = ["locations/first", "guides/second", "missions/third"].map(s => origin + s);
  const saved: string[] = [];
  const deps = {
    now: () => now, wait: async () => { waits++; },
    request: async (input: Parameters<typeof fetch>[0]) => {
      const url = String(input);
      if (url.endsWith("robots.txt")) return new Response(policy);
      if (url.endsWith(".xml")) return new Response(xml(urls, date));
      return new Response("<title>GTA 6 Guide</title><article><p>" + "Example text. ".repeat(50) + "</p></article>", { headers: { "content-type": "text/html" } });
    },
    duplicate: () => null, save: (item: { url: string }) => { saved.push(item.url); return item.url; }
  };
  const first = await discover(root, deps);
  assert.equal(first.discovered, 3);
  assert.equal(first.requests, 3);
  assert.equal(waits, 2);
  assert.equal(cachedArticle(root, saved[0]).title, "GTA 6 Guide");
  assert.equal((await discover(root, deps)).requests, 0);
  now += 3600000;
  const second = await discover(root, deps);
  assert.equal(second.requests, 4);
  assert.equal(second.duplicates, 2);
  assert.equal(second.discovered, 0);
  date = "2026-02-02"; now += 3600000;
  assert.equal((await discover(root, deps)).updated, 3);
  assert.equal(saved.length, 1);
});
test("403 暫停來源並保留其他流程，無影片時不啟動解碼", async t => {
  const root = fixture(t);
  const deps = { request: async () => new Response(null, { status: 403 }), wait: async () => { }, now: () => 123, duplicate: () => null, save: () => "" };
  const result = await discover(root, deps);
  assert.equal(result.requests, 1);
  assert.ok(result.next >= 86400000);
  assert.equal((await discover(root, deps)).requests, 0);
  assert.equal(scanLocalVideo(root).sampled, 0);
  fs.writeFileSync(path.join(root, ".automation/discovery.enabled"), "");
  let analyzed = false;
  const status = await runLocalAutomation({
    root, discovery: async () => result, runFeeds: async () => [], checkModel: async () => { },
    runIntake: async () => { analyzed = true; return []; }, command: async () => "", now: () => new Date().toISOString(), latestDeployment: async () => null
  });
  assert.ok(analyzed);
  assert.match(String(status.lastRun.error), /403/);
});

test("自動來源修正明確地理句型後只重新驗證一次，不改動隔離檔", async t => {
  const root = fixture(t), url = origin + "locations/sample";
  const dir = path.join(root, "data/inbox/quarantine");
  fs.mkdirSync(dir, { recursive: true });
  const original = path.join(dir, "source.json");
  const requests: string[] = [];
  let count = 0;
  const deps = {
    now: () => 1e9, wait: async () => { }, duplicate: () => null,
    request: async (input: Parameters<typeof fetch>[0]) => {
      const key = String(input);
      requests.push(key);
      if (key.endsWith("robots.txt")) return new Response(policy);
      if (key.endsWith(".xml")) return new Response(xml([url]));
      return new Response("<title>Vice City / GTA 6</title><article><p>Vice City — a city featured in GTA VI. " + "Public location description. ".repeat(30) + "</p></article>", { headers: { "content-type": "text/html" } });
    }, save: (item: unknown) => { if (!count++) fs.writeFileSync(original, JSON.stringify(item)); return original; }
  };
  const discovery = await discover(root, deps);
  const before = fs.readFileSync(original, "utf8");
  const error = { name: "source.json", reason: "[spatialCandidates] 地點「Vice City」的原文引句沒有明確地理語境" };
  fs.writeFileSync(path.join(root, ".automation/status.json"), JSON.stringify({ lastRun: { discovery, analysis: { errors: [error] } } }));
  assert.equal((await discover(root, deps)).added, 1);
  assert.equal((await discover(root, deps)).added, 0);
  assert.equal(requests.length, 3);
  assert.equal(count, 2);
  assert.equal(fs.readFileSync(original, "utf8"), before);
});
