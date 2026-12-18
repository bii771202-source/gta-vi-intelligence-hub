import {revision} from "./guide-revision.ts";
import { readPhoneShare } from "./github-inbox.ts";
import { spawnSync } from "node:child_process";
import { place, places, normalizeLabels } from "../src/lib/places.ts";
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import {
  rawSchema,
  intakeAiSchema,
  entrySchema,
  type Source,
} from "../src/lib/types.ts";
import type { ArticleContent } from "./article.ts";
import type { InboxItem } from "./lib.ts";
import {
  inferContentNature,
  moveFileExclusive,
  plainUrl,
  quarantineFileExclusive,
} from "./ollama-intake-core.ts";
import { validateSpatialCandidates } from "./spatial-extraction.ts";

const MODEL = "qwen2.5:3b";

export interface OllamaIntakeDependencies {
  root: string;
  inbox: string;
  processed: string;
  quarantine: string;
  sources: Source[];
  findDuplicate(url: string, title: string, excludeFile: string): string | null;
  fetchArticle(url: string, note?: string): Promise<ArticleContent>;
  generate(
    title: string,
    content: string,
    sourceRef: string,
  ): Promise<Record<string, unknown>>;
  recordBatch?(id: string, rows: readonly (readonly [string, unknown])[], base?:Record<string,string>): void;
  today(): string;
}

export interface OllamaIntakeResult {
  name: string;
  status: "processed" | "quarantined";
  id?: string;
  reason?: string;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "") || "item";
}

function sourceFor(
  url: string,
  sources: Source[],
  requested?: string,
): Source {
  const host = new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  const matches = sources.filter((source) => {
    if (requested && source.id !== requested) return false;
    try {
      return new URL(plainUrl(source.homepage))
        .hostname.toLowerCase()
        .replace(/^www\./, "") === host;
    } catch {
      return false;
    }
  });

  if (matches.length !== 1) {
    throw new Error(`網址網域無法唯一配對已登錄來源：${host}`);
  }

  return matches[0]!;
}

function parseWithContext<T>(stage: string, parse: () => T): T {
  try {
    return parse();
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`[${stage}] ${detail}`);
  }
}

function writeExclusive(file: string, value: unknown): void {
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + "\n", {
    flag: "wx",
  });
}

// Convert only generated prose. Never transform references, source titles or evidence.
function localizedProse(values: string[]) {
  let result = values;
  if (process.platform === "darwin") {
    const script = 'import Foundation; let s=String(decoding:FileHandle.standardInput.readDataToEndOfFile(),as:UTF8.self); print(s.applyingTransform(StringTransform("Simplified-Traditional"),reverse:false) ?? s)';
    const converted = spawnSync("/usr/bin/swift", ["-e", script], { input: JSON.stringify(values), encoding: "utf8", timeout: 30000 });
    if (converted.status === 0) {
      const output = JSON.parse(converted.stdout);
      if (Array.isArray(output) && output.length === values.length && output.every(v => typeof v === "string")) result = output;
    }
  }
  return result.map(value => {
    let text = normalizeLabels(value);
    for (const [english, zh] of places) text = text.replace(new RegExp("\\b" + english.replaceAll(" ", "\\s+") + "\\b", "gi"), zh);
    return text;
  });
}

export async function processIntakeFile(
  name: string,
  dependencies: OllamaIntakeDependencies,
): Promise<string> {
  const inboxPath = path.join(dependencies.inbox, name);
  const item = JSON.parse(
    fs.readFileSync(inboxPath, "utf8"),
  ) as InboxItem;

  const phone = item.note?.startsWith("phone:") ? readPhoneShare(dependencies.root,item.note) : undefined;
  if (phone && !phone.article && !phone.excerpt) {
    if (phone.body) {
      try {
        const result = await dependencies.generate("Private share",phone.body,"private");
        const spatial = validateSpatialCandidates(result.spatialCandidates ?? [],phone.body);
        const dest = path.join(dependencies.root,".automation","github-inbox",phone.id+".analysis");
        if (!fs.existsSync(dest)) writeExclusive(dest,{spatial});
      } catch { throw Error("私人文字分析失敗，原文已保留。"); }
    }
    throw Error("僅私人分享，缺少可公開引用的來源原文。");
  }
  if (phone && item.url !== phone.url) throw Error("分享來源不符");
  if (!item.url || !item.titleOriginal || !item.retrievedAt) {
    throw new Error("Inbox 缺少必要欄位 url、titleOriginal 或 retrievedAt。");
  }

  const articleUrl = plainUrl(item.url);
  const url = new URL(articleUrl);

  if (url.protocol !== "https:") {
    throw new Error("只接受 HTTPS 文章網址。");
  }

  const source = sourceFor(articleUrl, dependencies.sources, item.sourceId);
  const duplicate = dependencies.findDuplicate(
    articleUrl,
    item.titleOriginal,
    name,
  );

  const guide=item.note==="discovery:guide" && ["oplay","entertainment14"].includes(source.id);
  if (duplicate && !guide) {
    throw new Error(`重複情報，拒絕匯入：${duplicate}`);
  }

  const article = phone?.excerpt
    ? { title: source.name+" 公開摘錄 "+createHash("sha256").update(articleUrl).digest("hex").slice(0,16), content:phone.excerpt, url:articleUrl }
    : await dependencies.fetchArticle(articleUrl,item.note);

  if (!phone?.excerpt && article.content.trim().length < 500) {
    throw new Error("文章全文不足 500 字元。");
  }

  const details=guide ? article as ArticleContent & {entity:string;digest:string;category?:string}:null;
  if(details && (!/^[a-f0-9]{20}$/.test(details.entity)||details.url!==articleUrl||
    createHash("sha256").update(details.content.normalize("NFKC").replace(/\s+/g," ").trim()).digest("hex")!==details.digest))throw Error("攻略快照不符");
  const sourceRef = details ? source.id+"-"+details.digest.slice(0,20) : `${source.id}-${slug(article.title)}-${slug(item.retrievedAt)}`;
  const id = details ? "intake-guide-"+details.entity : `intake-${slug(sourceRef)}`;

  const updating=details && fs.existsSync(path.join(dependencies.root,"data/raw",id+".json"));
  if(guide && duplicate && (!updating||!duplicate.includes(id)))throw Error("攻略重複");
  const raw = parseWithContext("rawSchema", () => rawSchema.parse({
    id,
    sources: [{
      sourceId: source.id,
      sourceRef,
      titleOriginal: article.title,
      url: article.url,
      language: item.language || "en",
      publishedAt: item.publishedAt ?? null,
      retrievedAt: item.retrievedAt,
      readStatus: phone?.excerpt ? "partial_content" : "full_content",
    }],
  }));

  // Keep the extracted original private and immutable, including on model failure.
  const archive = path.join(dependencies.root, ".automation", "originals", id);
  fs.mkdirSync(archive, { recursive: true, mode: 0o700 });
  const snapshot = path.join(archive, createHash("sha256").update(article.content).digest("hex") + ".json");
  if (!fs.existsSync(snapshot)) writeExclusive(snapshot, { sourceRef, sourceId: source.id, retrievedAt: item.retrievedAt, ...article });

  const generated = await dependencies.generate(
    article.title,
    article.content,
    sourceRef,
  );
  const { category, tags, spatialCandidates, ...aiOutput } = generated;
  const spatial = parseWithContext("spatialCandidates", () =>
    validateSpatialCandidates(spatialCandidates ?? [], article.content),
  );
  if (spatial.length === 0) {
    throw new Error("原文沒有可驗證的 locations 或 mapInfo；資料已隔離，不建立正式情報檔。 ");
  }

  const ai = parseWithContext("intakeAiSchema", () => intakeAiSchema.parse({
    ...aiOutput,
    id,
    generatedBy: `Ollama ${MODEL}`,
    generatedAt: dependencies.today(),
  }));

  const topic = spatial.find(c => c.field === "locations" && article.title.toLowerCase().includes(c.value.toLowerCase()));
  const term = topic && place(topic.value);
  if (term && ai.titleZh === article.title) ai.titleZh = term.zh + "的地理位置";
  const [title, summary, ...claims] = localizedProse([ai.titleZh, ai.summaryZh, ...ai.claims.map(c => c.text)]);
  ai.titleZh = title;
  ai.summaryZh = summary;
  for (const [index, claim] of ai.claims.entries()) {
    claim.text = claims[index];
    if (
      claim.sourceRefs.length !== 1 ||
      claim.sourceRefs[0] !== sourceRef
    ) {
      throw new Error(`主張 ${claim.id} 引用了不存在或不允許的來源。`);
    }
  }

  const meta = parseWithContext("entrySchema", () => entrySchema.parse({
    id,
    category:details?.category??category,
    tags: Array.isArray(tags) ? tags.map(t => typeof t === "string" ? normalizeLabels(t) : t) : tags,
    locationTranslations: spatial.flatMap(({ field, value }) => {
      const term = place(value);
      return field === "locations" && term ? [{ original: value, spatialValue: value, traditionalChinese: term.zh, kind: "proper_name" }] : [];
    }),
    credibility: "C",
    credibilityReason:
      `由本機 ${MODEL} 依據已讀取文章整理；尚未完成本站獨立實測，採保守 C 級。`,
    prelaunch: false,
    updatedAt: dependencies.today(),
    chapter: "未標示",
    contentNature: inferContentNature(ai.claims),
    ...(spatial.some((candidate) => candidate.field === "locations")
      ? { locations: [...new Set(spatial.filter((candidate) => candidate.field === "locations").map((candidate) => candidate.value))] }
      : {}),
    ...(spatial.some((candidate) => candidate.field === "mapInfo")
      ? { mapInfo: [...new Set(spatial.filter((candidate) => candidate.field === "mapInfo").map((candidate) => candidate.value))] }
      : {}),
    ...(spatial.length > 0
      ? {
        spatialEvidence: spatial.map((candidate) => ({
          field: candidate.field,
          value: candidate.value,
          sourceRef,
          evidenceQuote: details && candidate.field==="locations" && candidate.evidenceQuote.startsWith(candidate.value+"在") && /[東西南北]/.test(candidate.evidenceQuote.split(/[；。]/)[0]) ?
            candidate.evidenceQuote.split(/[；。]/)[0] : candidate.evidenceQuote,
        })),
      }
      : {}),
  }));

  const dataDirs = ["raw", "ai", "entries"];
  for (const dir of dataDirs) {
    fs.mkdirSync(path.join(dependencies.root, "data", dir), {
      recursive: true,
    });
  }

  const files = [
    [path.join(dependencies.root, "data/raw", `${id}.json`), raw],
    [path.join(dependencies.root, "data/ai", `${id}.json`), ai],
    [path.join(dependencies.root, "data/entries", `${id}.json`), meta],
  ] as const;

  const update=updating?revision(dependencies.root,files):null;
  if(!update)for (const [file] of files) {
    if (fs.existsSync(file)) {
      throw new Error(
        `資料已存在，拒絕覆蓋：${path.relative(dependencies.root, file)}`,
      );
    }
  }

  const created: string[] = [];

  try {
    for (const [file, value] of update?.files??files) {
      if(update){
        writeExclusive(file+".next",value);
        fs.renameSync(file+".next",file);
      }else writeExclusive(file, value);
      created.push(file);
    }

    fs.mkdirSync(dependencies.processed, { recursive: true });
    dependencies.recordBatch?.(id, update?.files??files,update?.base);
    moveFileExclusive(inboxPath, path.join(dependencies.processed, name));
  } catch (error) {
    for (const file of created) {
      if(update)fs.writeFileSync(file,update.prior[files.findIndex(([f])=>f===file)]);
      else fs.rmSync(file, { force: true });
    }
    throw error;
  }

  return id;
}

export async function runOllamaIntake(
  dependencies: OllamaIntakeDependencies,
): Promise<OllamaIntakeResult[]> {
  if (!fs.existsSync(dependencies.inbox)) return [];

  const files = fs.readdirSync(dependencies.inbox)
    .filter((name) => name.endsWith(".json"));

  const results: OllamaIntakeResult[] = [];

  for (const name of files) {
    try {
      const id = await processIntakeFile(name, dependencies);
      results.push({ name, status: "processed", id });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      fs.mkdirSync(dependencies.quarantine, { recursive: true });

      quarantineFileExclusive(
        path.join(dependencies.inbox, name),
        path.join(dependencies.quarantine, name),
        reason,
      );

      results.push({ name, status: "quarantined", reason });
    }
  }

  return results;
}
