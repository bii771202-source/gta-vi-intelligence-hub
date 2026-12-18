import { definedPlaces } from "./spatial-extraction.ts";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import { normalizeUrl } from "../src/lib/dedupe.ts";
import { place } from "../src/lib/places.ts";
import { extractArticle, readLimitedResponse, validateArticleUrl, type ArticleContent } from "./article.ts";
import { findDuplicate, saveToInbox, today } from "./lib.ts";

const origin = "https://gta.guide";
const sitemap = origin + "/sitemap.xml";
const hour = 3600000;
const categories = ["locations", "guides", "missions"];
const excluded = /\b(?:advertisement|sponsored|affiliate|hardware|fps|graphics settings|benchmarks?|system requirements|preorder|patch notes|news|rumors?|leaks?|trailer|merch|drivers?|gpu|cpu|gta online)\b/i;
export const hash = (value: string) => createHash("sha256").update(value).digest("hex");
type Item = { url: string; section: string; version: string };
type Progress = {
  seen: Record<string, string>; done: Record<string, string>; hashes: Record<string, string>;
  retried?: Record<string, string>;
  failures: number; next: number; lastSuccess?: string; candidates: string[]; rotation: number
};
const initial = (): Progress => ({ seen: {}, done: {}, hashes: {}, failures: 0, next: 0, candidates: [], rotation: 0 });
export const defaults = {
  request: fetch, wait: () => new Promise<void>(resolve => setTimeout(resolve, 3500)),
  now: Date.now, duplicate: findDuplicate, save: saveToInbox
};

export function write(file: string, data: unknown) {
  const tmp = file + "." + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, file);
}

// This adapter is approved for one specific, unrestricted robots policy.
// A changed policy needs review, including a new user-agent group or crawl delay.
export function permitsIndex(text: string) {
  const rules = text.split(/\r?\n/).map(l => l.split("#")[0].trim().replace(/\s*:\s*/, ":").toLowerCase()).filter(Boolean);
  return rules.filter(l => !l.startsWith("host:")).join("\n") === "user-agent:*\nallow:/\nsitemap:" + sitemap;
}

export function parseIndex(text: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(text) || XMLValidator.validate(text) !== true) throw Error("無效 sitemap");
  const rows = new XMLParser({ processEntities: false, parseTagValue: false, isArray: n => n === "url" }).parse(text).urlset?.url;
  if (!Array.isArray(rows) || !rows.length) throw Error("找不到 sitemap 資料");
  const items = new Map<string, Item>(), candidates = new Set<string>();
  for (const row of rows) {
    if (typeof row.loc !== "string" || !row.loc.startsWith("https://")) continue;
    let u: URL;
    try { u = new URL(row.loc.replaceAll("&amp;", "&")); } catch { continue; }
    if (u.username || u.password || u.port) continue;
    if (u.origin !== origin) { if (candidates.size < 100) candidates.add(u.origin); continue; }
    const url = normalizeUrl(u.href);
    const match = /^https:\/\/gta\.guide\/gta-6\/(locations|guides|missions)\/([a-z0-9-]+)$/.exec(url);
    if (!match || excluded.test(match[2].replaceAll("-", " "))) continue;
    const version = typeof row.lastmod === "string" && Number.isFinite(Date.parse(row.lastmod)) ? row.lastmod : "undated";
    items.set(url, { url, section: match[1], version });
  }
  return { items: [...items.values()], candidates: [...candidates] };
}

export const cachePath = (root: string, url: string) => path.join(root, ".automation", "discovery", hash(url) + ".json");
export function cachedArticle(root: string, url: string): ArticleContent {
  if(!/^https:\/\/(?:oplay\.cc\/gta6\/|www\.entertainment14\.net\/blog\/post\/)/.test(url))validateArticleUrl(url);
  const article = JSON.parse(fs.readFileSync(cachePath(root, url), "utf8"));
  if (article.url !== url || typeof article.content !== "string" || typeof article.title !== "string") throw Error("搜尋快照不符");
  return article;
}

// Retry only a previous automatic context failure when a newly supported
// definition is present in the identical cached body. Never move a quarantine file.
function revisedDefinition(root: string, state: Progress, deps: typeof defaults) {
  const status = path.join(root, ".automation/status.json");
  if (state.failures || !fs.existsSync(status)) return;
  const previous = JSON.parse(fs.readFileSync(status, "utf8")).lastRun;
  const url = previous?.discovery?.queued?.[0];
  const failure = previous?.analysis?.errors?.[0];
  if (!url || previous?.discovery?.added !== 1 || !state.done[url] ||
    state.retried?.[url] === state.done[url] || !failure?.reason?.startsWith("[spatialCandidates] 地點「") ||
    !failure.reason.endsWith("沒有明確地理語境") || path.basename(failure.name) !== failure.name) return;
  const file = path.join(root, "data/inbox/quarantine", failure.name);
  if (!fs.existsSync(file)) return;
  const item = JSON.parse(fs.readFileSync(file, "utf8"));
  if (item.note !== "discovery:gta-guide" || item.sourceId !== "gta-guide" || item.url !== url) return;
  const article = cachedArticle(root, url);
  const key = hash(article.content.normalize("NFKC").replace(/\s+/g, " ").toLowerCase());
  if (state.hashes[key] !== url || deps.duplicate(url, article.title) ||
    !definedPlaces(article.content).some(c => failure.reason.includes("「" + c.value + "」") &&
      article.title.toLowerCase().includes(c.value.toLowerCase()))) return;
  deps.save({ url, titleOriginal: article.title, language: "en", publishedAt: null, retrievedAt: item.retrievedAt, sourceId: "gta-guide", note: "discovery:gta-guide" });
  state.retried ??= {};
  state.retried[url] = state.done[url];
  return url;
}

export async function discover(root: string, deps = defaults) {
  const dir = path.join(root, ".automation/discovery");
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const file = path.join(dir, "state.json");
  const state: Progress = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : initial();
  const stats = {
    source: "gta-guide", requests: 0, indexed: 0, discovered: 0, updated: 0, fetched: 0, duplicates: 0, added: 0,
    queued: [] as string[], results: [] as { url: string; result: string }[], error: null as string | null, next: state.next
  };
  const retry = revisedDefinition(root, state, deps);
  if (retry) {
    write(file, state);
    stats.queued.push(retry);
    stats.results.push({ url: retry, result: "revalidate-definition" });
    stats.added++;
    return stats;
  }
  const started = deps.now();
  if (started < state.next) return { ...stats, paused: true };
  let delay = 0;
  async function get(url: string) {
    if (stats.requests >= 4) throw Error("請求已達上限");
    if (stats.requests) await deps.wait();
    stats.requests++;
    const res = await deps.request(url, {
      headers: { "user-agent": "GTA-VI-Intelligence-Hub/1.0 (+https://bii771202-source.github.io/gta-vi-intelligence-hub/)" },
      signal: AbortSignal.timeout(20000), redirect: "manual"
    });
    if (res.status !== 200 || res.redirected) {
      const retry = res.headers.get("retry-after");
      if (retry) delay = /^\d+$/.test(retry) ? Number(retry) * 1000 : Math.max(0, (Date.parse(retry) || 0) - deps.now());
      if ([401, 403, 451].includes(res.status) || res.status < 400) delay = Math.max(delay, 24 * hour);
      await res.body?.cancel();
      throw Error("HTTP " + res.status);
    }
    const type = res.headers.get("content-type")?.toLowerCase() ?? "";
    if (url !== sitemap && !url.endsWith("/robots.txt") && !type.includes("text/html")) throw Error("非 HTML 文章");
    const text = await readLimitedResponse(res);
    if (/<title>[^<]*(just a moment|attention required|captcha|sign in|log in)|cf-chl-|<form[^>]+captcha/i.test(text)) {
      delay = 24 * hour; throw Error("需要人工驗證，停止存取");
    }
    return text;
  }
  try {
    if (!permitsIndex(await get(origin + "/robots.txt"))) { delay = 24 * hour; throw Error("robots 政策不符"); }
    const { items, candidates } = parseIndex(await get(sitemap));
    state.candidates = [...new Set([...state.candidates, ...candidates])].slice(0, 100);
    stats.indexed = items.length;
    for (const { url, version } of items) {
      if (!state.seen[url]) stats.discovered++;
      else if (state.seen[url] !== version) stats.updated++;
      state.seen[url] = version;
    }
    const rank = (i: Item) => (categories.indexOf(i.section) - state.rotation + 3) % 3;
    const known = (i: Item) => Number(Boolean(place(i.url.split("/").at(-1)!.replaceAll("-", " "))));
    const queue = items.filter(i => state.done[i.url] !== i.version)
      .sort((a, b) => rank(a) - rank(b) || known(b) - known(a) || b.version.localeCompare(a.version));
    for (const { url, version, section } of queue) {
      if (stats.requests >= 4 || stats.added) break;
      const finish = (result: string) => {
        state.done[url] = version;
        stats.results.push({ url, result });
      };
      if (deps.duplicate(url, "")) { stats.duplicates++; finish("known-url"); continue; }
      const html = await get(url);
      stats.fetched++;
      let article: ArticleContent;
      try { article = { ...extractArticle(html), url }; }
      catch { finish("insufficient-text"); continue; }
      if (!/\b(?:gta|grand theft auto)\s*(?:6|vi)\b/i.test(article.title + " " + article.content.slice(0, 350)) ||
        excluded.test(article.title) || article.title.length > 300) { finish("not-relevant"); continue; }
      const key = hash(article.content.normalize("NFKC").replace(/\s+/g, " ").toLowerCase());
      if (state.hashes[key] || deps.duplicate(url, article.title)) { stats.duplicates++; finish("duplicate"); continue; }
      write(cachePath(root, url), article);
      deps.save({ url, titleOriginal: article.title, language: "en", publishedAt: null, retrievedAt: today(), sourceId: "gta-guide", note: "discovery:gta-guide" });
      state.hashes[key] = url;
      state.rotation = (categories.indexOf(section) + 1) % categories.length;
      stats.queued.push(url);
      stats.added++;
      finish("inbox");
    }
    state.failures = 0;
    state.lastSuccess = new Date(deps.now()).toISOString();
    state.next = started + hour - 60000; // tolerate launchd jitter
  } catch (error) {
    state.failures++;
    stats.error = String(error);
    state.next = deps.now() + Math.max(delay, Math.min(24, 2 ** Math.min(state.failures, 5)) * hour);
  }
  stats.next = state.next;
  write(file, state);
  return stats;
}
