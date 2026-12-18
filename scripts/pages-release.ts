import { enabled, batchFile, type Plan } from "./intake-policy.ts";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { getEntries, getPublicEntries } from "../src/lib/data.ts";

const repo = "bii771202-source/gta-vi-intelligence-hub";
const base = "/gta-vi-intelligence-hub";
const site = "https://bii771202-source.github.io" + base;
const allowed = new Set(["https://github.com/" + repo + ".git", "git@github.com:" + repo + ".git"]);
type Command = (name: string, args: string[]) => Promise<string>;
type Pending = { sha: string; ids: string[]; published: string[]; excluded: string[]; sitemap: string[] };
const digest = (file: string) => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const locations = (xml: string) => Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g), m => m[1]).sort();

export function approvedChanges(root: string, status: string, plan: Plan) {
  const files = status.split("\0").filter(Boolean).map(line => {
    const file = line.slice(3);
    const revision=line.startsWith(" M ") && /^data\/(entries|ai|raw)\/intake-guide-[a-f0-9]{20}\.json$/.test(file) && plan.prior?.[file];
    if ((!line.startsWith("?? ") && !revision) || !/^data\/(entries|ai|raw)\/intake-[a-z0-9-]+\.json$/.test(file))
      throw Error("存在未核准修改或暫存內容");
    const target = path.join(root, file);
    if (fs.realpathSync(target) !== target || digest(target) !== plan.files[file]) throw Error("核准雜湊不符 " + file);
    if (/(?:github_pat_|gh[pousr]_)[a-zA-Z0-9_]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY-----/i.test(fs.readFileSync(target, "utf8"))) {
      throw Error("核准檔案含疑似憑證");
    }
    return file;
  });
  for (const file of files) {
    const name = path.basename(file);
    if (!["raw", "ai", "entries"].every(dir => files.includes("data/" + dir + "/" + name))) throw Error("缺少匯入三件組");
  }
  if (files.length !== Object.keys(plan.files).length) throw Error("核准清單與修改不符");
  return files.sort();
}

async function read(url: string) {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(15000) });
  if (response.status === 404 && url.startsWith(site + "/intel/")) return "";
  if (response.status !== 200) throw Error(url + " HTTP " + response.status);
  const text = await response.text();
  if (!text.trim()) throw Error("空白回應 " + url);
  return text;
}

export async function verifyPages(p: Pending, request = read) {
  if (JSON.parse(await request(site + "/version.json?sha=" + p.sha)).sha !== p.sha) throw Error("線上版本不符");
  const html = await request(site + "/");
  const xml = await request(site + "/sitemap.xml");
  const urls = locations(xml);
  if (!xml.includes("<urlset") || !urls.includes(site + "/") || JSON.stringify(urls) !== JSON.stringify(p.sitemap))
    throw Error("Sitemap 不符合核准建置");
  const ids = urls.filter(u => u.startsWith(site + "/intel/")).map(u => u.split("/").at(-2)).sort();
  if (JSON.stringify(ids) !== JSON.stringify(p.published)) throw Error("公開清單不符");
  const search = await request(site + "/search/");
  if (p.excluded.some(id => [html, search, xml].some(s => s.includes("/intel/" + id + "/")))) throw Error("發現隔離情報");
  for (const id of p.excluded) {
    if ((await request(site + "/intel/" + id + "/")) !== "") throw Error("隔離頁可被直接讀取 " + id);
  }
  for (const id of p.ids) {
    const page = await request(site + "/intel/" + id + "/");
    if (!ids.includes(id) || !page.includes("<h1") || !page.includes(base + "/_next/") || !search.includes(id)) throw Error("情報驗證失敗 " + id);
  }
  const assets = [...html.matchAll(/(?:href|src)="([^"]+\.(?:css|js)(?:\?[^"]*)?)"/g)].map(m => m[1]);
  for (const ext of [".css", ".js"]) {
    const selected = assets.filter(a => a.split("?")[0].endsWith(ext));
    if (!selected.length || selected.some(a => !a.startsWith(base + "/_next/"))) throw Error("basePath 或資源錯誤");
    for (const asset of new Set(selected)) {
      const data = await request(new URL(asset, site).href);
      if (!data.trim() || /^\s*</.test(data)) throw Error("資源無效");
    }
  }
}

export async function release(root: string, command: Command, request = read, publicIds = () => getPublicEntries().map(e => e.id)) {
  const dir = path.join(root, ".automation");
  const config = path.join(dir, "release.json");
  const pending = path.join(dir, "pages.pending.json");
  const git = async (...args: string[]) => (await command("git", args)).trimEnd();
  const head = () => git("rev-parse", "HEAD");
  const remote = async () => (await git("ls-remote", "--exit-code", "origin", "refs/heads/main")).split(/\s/)[0];
  const batch = batchFile(root);
  const validateCommit = async (sha: string, plan: Plan) => {
    const files = Object.keys(plan.files).sort();
    if (await head() !== sha || await git("rev-parse", "HEAD^") !== plan.head ||
      await git("branch", "--show-current") !== "main" || await git("status", "--porcelain", "--untracked-files=all") ||
      !allowed.has(await git("remote", "get-url", "--push", "--all", "origin")) ||
      !allowed.has(await git("remote", "get-url", "origin")) || await remote() !== plan.head)
      throw Error("提交後狀態有變，停止推送");
    const changes = (await git("diff", "--name-only", plan.head, sha)).split("\n").sort();
    if (JSON.stringify(changes) !== JSON.stringify(files)) throw Error("提交超出核准範圍");
    for (const f of files) {
      const content = await command("git", ["show", sha + ":" + f]);
      if (createHash("sha256").update(content).digest("hex") !== plan.files[f]) throw Error("提交內容不符");
    }
  };
  if (fs.existsSync(pending)) {
    const p: Pending = JSON.parse(fs.readFileSync(pending, "utf8"));
    if (!/^[a-f0-9]{40}$/.test(p.sha)) throw Error("無效部署 SHA");
    const runs = JSON.parse(await request("https://api.github.com/repos/" + repo + "/actions/workflows/deploy.yml/runs?event=push&branch=main&head_sha=" + p.sha));
    const run = runs.workflow_runs.find((r: { head_sha: string }) => r.head_sha === p.sha);
    if (!run && await remote() !== p.sha) {
      if (!enabled(root)) return { state: "disabled" };
      const archive = path.join(dir, "manifest-" + p.sha + ".json");
      const saved: Plan = JSON.parse(fs.readFileSync(archive, "utf8"));
      const files = Object.keys(saved.files);
      approvedChanges(root, files.map(f => "?? " + f).join("\0"), saved);
      if (!files.length) throw Error("缺少匯入紀錄");
      await validateCommit(p.sha, saved);
      if (!enabled(root)) throw Error("已停用");
      await git("push", "--no-follow-tags", "origin", p.sha + ":refs/heads/main");
      return { state: "submitted", sha: p.sha };
    }
    if (!run || run.status !== "completed") return { state: "waiting", sha: p.sha };
    if (run.conclusion !== "success") throw Error("Pages 部署失敗 " + p.sha + " " + run.conclusion);
    await verifyPages(p, request);
    const result = { state: "verified", sha: p.sha, url: run.html_url, verifiedAt: new Date().toISOString() };
    fs.writeFileSync(path.join(dir, "verified-" + p.sha + ".json"), JSON.stringify(result));
    fs.unlinkSync(pending);
    return result;
  }
  if (!fs.existsSync(config)) return { state: "disabled" };
  if (fs.realpathSync(config) !== config) throw Error("拒絕連結的發布設定");
  const originalPlan = fs.readFileSync(config, "utf8");
  if (!enabled(root)) return { state: "disabled" };
  const plan: Plan = fs.existsSync(batch) ? JSON.parse(fs.readFileSync(batch, "utf8")) : { head: "", files: {} };
  const checkConsent = () => {
    if (fs.realpathSync(config) !== config || fs.readFileSync(config, "utf8") !== originalPlan) {
      throw Error("發布設定已變更，請重新核准");
    }
  };

  const check = async () => {
    const status = await command("git", ["status", "--porcelain=v1", "-z", "--untracked-files=all"]);
    const files = approvedChanges(root, status, plan);
    for(const file of files)if(plan.prior?.[file]){
      const old=await command("git",["show",plan.head+":"+file]);
      if(createHash("sha256").update(old).digest("hex")!==plan.prior[file])throw Error("攻略基準不符");
    }
    if (!files.length) return files;
    if (await git("ls-files", "--", ".automation") || await git("branch", "--show-current") !== "main" || await head() !== plan.head ||
      !allowed.has(await git("remote", "get-url", "--push", "--all", "origin")) ||
      !allowed.has(await git("remote", "get-url", "origin")) || await remote() !== plan.head)
      throw Error("分支、遠端或核准基準不符");
    return files;
  };
  const files = await check();
  if (!files.length) return { state: "unchanged" };
  await command("npm", ["run", "check"]);
  const published = publicIds().sort();
  const ids = [...new Set(files.map(f => path.basename(f, ".json")))];
  if (ids.some(id => !published.includes(id))) throw Error("修改未通過空間發布規則");
  const excluded = getEntries().map(e => e.id).filter(id => !published.includes(id));
  const sitemap = locations(fs.readFileSync(path.join(root, "out/sitemap.xml"), "utf8"));
  if (!sitemap.includes(site + "/") || ids.some(id => !sitemap.includes(site + "/intel/" + id + "/"))) throw Error("建置清單不完整");
  if (JSON.stringify(await check()) !== JSON.stringify(files)) throw Error("驗收期間資料變動");
  checkConsent();
  await git("add", "--", ...files);
  checkConsent();
  await git("commit", "--only", "-m", "Publish approved intelligence", "--", ...files);
  const sha = await head();
  await validateCommit(sha, plan);
  checkConsent();
  fs.renameSync(batch, path.join(dir, "manifest-" + sha + ".json"));
  fs.writeFileSync(pending, JSON.stringify({ sha, ids, published, excluded, sitemap }), { flag: "wx", mode: 0o600 });
  // Pin the refspec to the audited commit, never the moving local branch.
  await git("push", "--no-follow-tags", "origin", sha + ":refs/heads/main");
  return { state: "submitted", sha };
}
