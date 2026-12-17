import fs from "node:fs";
import path from "node:path";
import { getPublicEntries } from "../src/lib/data.ts";
import { getPublicGuides } from "../src/lib/guides.ts";
import { visibleCategories } from "../src/lib/categories.ts";
import { spatialDetails } from "../src/lib/spatial.ts";

const OUT = path.resolve("out");
const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";
const SITE_URL = "https://bii771202-source.github.io/gta-vi-intelligence-hub";

function fail(message: string): never {
  throw new Error(`靜態輸出驗證失敗：${message}`);
}

function requireFile(relative: string): string {
  const file = path.join(OUT, relative);
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) fail(`缺少 out/${relative}`);
  return fs.readFileSync(file, "utf8");
}

if (!fs.existsSync(OUT)) fail("找不到 out/，請先執行 next build");

const entries = getPublicEntries();
const guides = getPublicGuides();
const categories = visibleCategories([...entries, ...guides]);
const intelIds = new Set(entries.map((entry) => entry.id));
const sentinel = "__no_published_intel__";
const intelRoot = path.join(OUT, "intel");
const emittedIntelIds = fs.existsSync(intelRoot)
  ? fs.readdirSync(intelRoot, { withFileTypes: true }).filter((item) => item.isDirectory()).map((item) => item.name)
  : [];

if (entries.length === 0) {
  if (emittedIntelIds.length !== 1 || emittedIntelIds[0] !== sentinel) {
    fail(`沒有公開情報時，預期只有空清單頁 ${sentinel}`);
  }
} else {
  for (const id of intelIds) {
    const html = requireFile(`intel/${id}/index.html`);
    if (!html.includes("<main id=\"main\"") || (html.match(/<h1\b/g) ?? []).length !== 1) {
      fail(`情報頁 ${id} 缺少 main 或唯一 h1`);
    }
    if (!html.includes(`lang=\"zh-Hant-TW\"`)) fail(`情報頁 ${id} 缺少文件語系`);
    if (BASE_PATH && !html.includes(`${BASE_PATH}/_next/`)) fail(`情報頁 ${id} 的靜態資源缺少 basePath`);
    if (!BASE_PATH && !html.includes("/_next/")) fail(`情報頁 ${id} 缺少 Next 靜態資源`);
    for (const translation of entries.find((entry) => entry.id === id)?.locationTranslations ?? []) {
      if (!html.includes(translation.original) || !html.includes(translation.traditionalChinese)) {
        fail(`情報頁 ${id} 未同時輸出地名中英文：${translation.original}`);
      }
      if (translation.kind === "location_description" && !html.includes("地點描述，非正式地名")) {
        fail(`情報頁 ${id} 未標示描述性地點名稱`);
      }
    }
  }

  const unexpected = emittedIntelIds.filter((id) => !intelIds.has(id));
  if (unexpected.length > 0) fail(`輸出了不符合發布條件的情報頁：${unexpected.join(", ")}`);
}

const locationsHtml = requireFile("locations/index.html");
if ((locationsHtml.match(/<h1\b/g) ?? []).length !== 1) fail("地點列表缺少唯一 h1");
for (const entry of entries) {
  const detail = spatialDetails(entry).map((item) => item.value).join(" ");
  for (const translation of entry.locationTranslations ?? []) {
    if (!locationsHtml.includes(translation.traditionalChinese)) {
      fail(`地點列表缺少繁中名稱：${translation.traditionalChinese}`);
    }
  }
  if (!detail && (entry.locations || entry.mapInfo)) fail(`公開情報 ${entry.id} 的空間內容無法呈現`);
}

for (const category of categories) requireFile(`category/${category.slug}/index.html`);
for (const guide of guides) requireFile(`guides/${guide.slug}/index.html`);

const sitemap = requireFile("sitemap.xml");
const sitemapUrls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]!);
if (new Set(sitemapUrls).size !== sitemapUrls.length) fail("sitemap 有重複 URL");
const expectedPaths = [
  "", "/search", "/community", "/characters", "/vehicles", "/weapons", "/locations", "/map",
  "/credibility", "/sources", "/changelog", "/submit",
  ...categories.map((category) => `/category/${category.slug}`),
  ...entries.map((entry) => `/intel/${entry.id}`),
  ...guides.map((guide) => `/guides/${guide.slug}`),
];
const expectedUrls = new Set(expectedPaths.map((route) => `${SITE_URL}${route}/`));
for (const url of expectedUrls) if (!sitemapUrls.includes(url)) fail(`sitemap 缺少公開頁：${url}`);
for (const url of sitemapUrls) {
  const intelMatch = url.match(/\/intel\/([^/]+)\/$/);
  if (intelMatch && !intelIds.has(intelMatch[1]!)) fail(`sitemap 列出不可公開情報：${url}`);
}

const htmlFiles: string[] = [];
function collectHtml(dir: string): void {
  for (const item of fs.readdirSync(dir, { withFileTypes: true })) {
    const file = path.join(dir, item.name);
    if (item.isDirectory()) collectHtml(file);
    else if (file.endsWith(".html")) htmlFiles.push(file);
  }
}
collectHtml(OUT);
for (const file of htmlFiles) {
  const html = fs.readFileSync(file, "utf8");
  const relativeFile = path.relative(OUT, file);
  for (const [, href] of html.matchAll(/<a\b[^>]*\bhref=\"([^\"]+)\"/g)) {
    if (!href?.startsWith("/") || href.startsWith("//")) continue;
    if (BASE_PATH && !href.startsWith(`${BASE_PATH}/`)) fail(`${relativeFile} 有未帶 basePath 的內部連結 ${href}`);
  }
  const assetPatterns = [
    /<(?:script|img|source)\b[^>]*\bsrc=\"([^\"]+)\"/g,
    /<link\b(?=[^>]*\brel=\"stylesheet\")[^>]*\bhref=\"([^\"]+)\"/g,
  ];
  for (const pattern of assetPatterns) {
    for (const [, src] of html.matchAll(pattern)) {
      if (!src?.startsWith("/") || src.startsWith("//")) continue;
      if (BASE_PATH && !src.startsWith(`${BASE_PATH}/`)) fail(`${relativeFile} 有未帶 basePath 的資源路徑 ${src}`);
    }
  }
}

console.log(`靜態輸出驗證通過：${entries.length} 筆公開情報頁、${categories.length} 個分類頁、${guides.length} 篇攻略；sitemap ${sitemapUrls.length} 個 URL；檢查 ${htmlFiles.length} 份 HTML。basePath=${BASE_PATH || "(empty)"}`);

// Bind the deployed static artifact to the Actions checkout, without exposing local state.
if (process.env.GITHUB_ACTIONS === "true" && /^[0-9a-f]{40}$/.test(process.env.GITHUB_SHA ?? "")) {
  fs.writeFileSync(path.join(OUT, "version.json"), JSON.stringify({ sha: process.env.GITHUB_SHA }));
}
