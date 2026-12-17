import { normalizeLabels } from "./places.ts";
/** 只在建置時執行：讀取 data/ 與 content/，驗證後合併。 */
import fs from "node:fs";
import path from "node:path";
import matter from "gray-matter";
import type { z } from "zod";
import { aiSchema, entrySchema, humanSchema, rawSchema, sourceSchema, type Entry, type Source } from "./types.ts";
import type { SearchDoc } from "./search.ts";
import { getClaimVerificationStatus, getClaimsVerificationStatus, hasReadableDirectSourceEvidence, hasVerifiedSourceEvidence, publishBlocker } from "./publish.ts";
import { locationTranslationProblems, spatialEvidenceProblems } from "./spatial.ts";

const ROOT = process.cwd();

function readJson<S extends z.ZodType>(file: string, schema: S): z.infer<S> {
  const rel = path.relative(ROOT, file);
  const result = schema.safeParse(JSON.parse(fs.readFileSync(file, "utf8")));
  if (!result.success) {
    const issues = result.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`${rel} 格式錯誤 — ${issues}`);
  }
  return result.data;
}

function readDir<S extends z.ZodType<{ id: string }>>(dir: string, schema: S): Map<string, z.infer<S>> {
  const full = path.join(ROOT, "data", dir);
  const map = new Map<string, z.infer<S>>();
  if (!fs.existsSync(full)) return map;
  for (const name of fs.readdirSync(full).filter((n) => n.endsWith(".json")).sort()) {
    const item = readJson(path.join(full, name), schema);
    if (`${item.id}.json` !== name) throw new Error(`data/${dir}/${name}: id 必須與檔名相同`);
    map.set(item.id, item);
  }
  return map;
}

export function getSources(): Source[] {
  return readJson(path.join(ROOT, "data", "sources.json"), sourceSchema.array());
}

export function getEntries(): Entry[] {
  const sources = new Map(getSources().map((s) => [s.id, s]));
  const raws = readDir("raw", rawSchema);
  const ais = readDir("ai", aiSchema);
  const metas = readDir("entries", entrySchema);
  const humans = readDir("human", humanSchema);

  for (const [label, map] of [["raw", raws], ["ai", ais], ["human", humans]] as const) {
    for (const id of map.keys()) {
      if (!metas.has(id)) throw new Error(`data/${label}/${id}.json 沒有對應的 data/entries 檔案`);
    }
  }

  return [...metas.values()]
    .map((meta): Entry => {
      const raw = raws.get(meta.id);
      const ai = ais.get(meta.id);
      if (!raw || !ai) throw new Error(`${meta.id}: 缺少 raw 或 ai 檔案`);
      const spatialIssues = spatialEvidenceProblems(meta, raw.sources);
      if (spatialIssues.length > 0) {
        throw new Error(`${meta.id}: 空間資訊來源依據錯誤 — ${spatialIssues.join("；")}`);
      }
      const translationIssues = locationTranslationProblems(meta);
      if (translationIssues.length > 0) {
        throw new Error(`${meta.id}: 地點翻譯資料錯誤 — ${translationIssues.join("；")}`);
      }
      const human = humans.get(meta.id) ?? null;
      const merged = raw.sources.map((s) => {
        const source = sources.get(s.sourceId);
        if (!source) throw new Error(`${meta.id}: 未登錄的來源 ${s.sourceId}`);
        return {
          ...s,
          sourceName: source.name,
          sourceKind: source.kind,
          verificationEligible: source.verificationEligible,
          independenceGroup: source.independenceGroup,
        };
      });
      const verifiedClaims = (ai.claims ?? []).map((claim) => ({
        ...claim,
        text: normalizeLabels(claim.text),
        verificationStatus: getClaimVerificationStatus(claim, merged),
      }));
      const credibility = human?.credibility ?? meta.credibility;
      const hasReadableEvidence = hasReadableDirectSourceEvidence({
        sources: merged,
      });
      const hasVerifiedEvidence = hasVerifiedSourceEvidence({
        contentNature: meta.contentNature,
        sources: merged,
      });
      const legacyVerificationStatus =
        (meta.verificationStatus === "verified" && !hasVerifiedEvidence) ||
        (meta.verificationStatus === "partially_verified" &&
          !hasReadableEvidence)
          ? "unverified"
          : meta.verificationStatus;

      const verificationStatus =
        ai.claims && ai.claims.length > 0
          ? getClaimsVerificationStatus(ai.claims, merged)
          : legacyVerificationStatus;
      return {
        ...meta,
        credibility,
        verificationStatus,
        titleZh: normalizeLabels(human?.titleZh ?? ai.titleZh),
        summaryZh: normalizeLabels(human?.summaryZh ?? ai.summaryZh),
        humanReviewed: human !== null,
        verifiedClaims,
        sources: merged,
        publishedAt: raw.sources[0]!.publishedAt,
        raw,
        ai,
        human,
      };
    })
    .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? "") || a.id.localeCompare(b.id));
}

/** 只回傳符合公開政策的資料；原始資料仍由 getEntries() 完整驗證與保留。 */
export function toPublishInput(entry: Entry) {
  return {
    ...entry,
    steps: entry.ai.steps,
    testRecords: entry.testRecords,
    sources: entry.sources,
  };
}

export function getPublicEntries(): Entry[] {
  return getEntries().filter((entry) => publishBlocker(toPublishInput(entry)) === null);
}

export function toSearchDocs(entries: Entry[]): SearchDoc[] {
  return entries.map((e) => ({
    id: e.id,
    titleZh: e.titleZh,
    titleOriginal: e.sources[0]!.titleOriginal,
    summaryZh: e.summaryZh,
    category: e.category,
    tags: e.tags,
    grade: e.credibility,
  }));
}

export interface Guide {
  slug: string;
  title: string;
  summary: string;
  category: string;
  updatedAt: string;
  refs: string[];
  body: string;
}

export function getGuides(): Guide[] {
  const dir = path.join(ROOT, "content", "guides");
  return fs
    .readdirSync(dir)
    .filter((n) => n.endsWith(".md"))
    .map((name) => {
      const { data, content } = matter(fs.readFileSync(path.join(dir, name), "utf8"));
      for (const key of ["title", "summary", "category", "updatedAt", "refs"]) {
        if (data[key] === undefined) throw new Error(`content/guides/${name}: 缺少 ${key}`);
      }
      return { slug: name.replace(/\.md$/, ""), body: content, ...(data as Omit<Guide, "slug" | "body">) };
    });
}
