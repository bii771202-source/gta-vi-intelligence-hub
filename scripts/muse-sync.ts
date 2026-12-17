import { place } from "../src/lib/places.ts";
import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { normalizeUrl } from "../src/lib/dedupe.ts";
import { convertSocial, convertVideos } from "./muse-convert.ts";
import { validateSpatialCandidates } from "./spatial-extraction.ts";
import { askOllama } from "./ollama-intake.ts";
import { withRetry } from "./retry.ts";

type Row = Record<string, unknown>;
type Progress = { files: Record<string, string>; revisions: Record<string, string>; lastSuccess?: string };
const hash = (input: string) => createHash("sha256").update(input).digest("hex");
function save(file: string, value: unknown) {
  const tmp = file + "." + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600, flag: "wx" });
  fs.renameSync(tmp, file);
}

// Only a trusted local decoder can supply frames. Export metadata cannot invoke this adapter.
export interface FrameAnalyzer {
  analyze(frame: Uint8Array, timestampMs: number): Promise<{ approximateRegion: string; visibleMapLabel: string; uncertain: boolean } | null>;
}
export async function frameEvidence(adapter: FrameAnalyzer, frame: Uint8Array, timestampMs: number) {
  if (!frame.length || !Number.isSafeInteger(timestampMs) || timestampMs < 0) throw Error("缺少影格或時間戳");
  const result = await adapter.analyze(frame, timestampMs);
  if (!result?.visibleMapLabel.trim() || !result.approximateRegion.trim()) return null;
  return { ...result, timestampMs, precision: "approximate", disposition: "quarantined", frameHash: createHash("sha256").update(frame).digest("hex") };
}

export function videoText(row: Row) {
  const parts: { kind: string; timestamp: unknown; text: string }[] = [];
  for (const kind of ["description", "subtitles", "captions", "transcript", "chapters", "segments"]) {
    const input = row[kind];
    for (const item of Array.isArray(input) ? input : [input]) {
      if (typeof item === "string" && item.includes("-->")) {
        for (const block of item.replaceAll("\r", "").split(/\n\s*\n/)) {
          const lines = block.split("\n");
          const i = lines.findIndex(line => line.includes("-->"));
          if (i >= 0) parts.push({ kind, timestamp: lines[i], text: lines.slice(i + 1).join("\n") });
        }
      } else if (item) {
        const text = typeof item === "string" ? item : item.original_text ?? item.text ?? item.title;
        if (typeof text === "string") parts.push({ kind, timestamp: item.timestamp ?? item.start ?? null, text });
      }
    }
  }
  return parts;
}

async function analyzeVideo(row: Row, generate: typeof askOllama) {
  const parts = videoText(row);
  const evidence: Row[] = [];
  const rejected: Row[] = [];
  const translations = new Map(Object.entries((row.translations ?? {}) as Row));
  let batch: typeof parts = [];
  async function flush() {
    const text = batch.map(p => p.text).join("\n");
    if (!text.trim()) return;
    const output = await generate(String(row.titleOriginal ?? row.title ?? ""), text, "local-video", true);
    const proposals = output.spatialCandidates ?? [];
    if (!Array.isArray(proposals) || proposals.length > 30) throw Error("影片空間候選格式錯誤");
    for (const proposal of proposals) {
      const quote = proposal?.evidenceQuote;
      const matches = batch.filter(p => typeof quote === "string" && quote.trim() && p.text.includes(quote));
      let candidate;
      try {
        if (!matches.length) throw Error("找不到同一片段的逐字引句");
        try {
          [candidate] = validateSpatialCandidates([proposal], matches[0].text);
        } catch (error) {
          // A short excerpt may omit context. Only expand inside its unique original cue.
          if (matches.length !== 1 || !quote.includes(proposal.value) || matches[0].text.length > 400) throw error;
          [candidate] = validateSpatialCandidates([{ ...proposal, evidenceQuote: matches[0].text }], matches[0].text);
        }
      } catch (error) {
        rejected.push({ proposal, reason: String(error) });
        continue;
      }
      const term = place(candidate.value);
      const zh = term?.zh ?? translations.get(candidate.value) ?? (output.translations as Row | undefined)?.[candidate.value];
      evidence.push({
        ...candidate, translationZh: typeof zh === "string" ? zh : null, translationUncertain: !term,
        uncertain: true, origin: "text", references: matches.map(({ kind, timestamp }) => ({ kind, timestamp }))
      });
    }
  }
  let size = 0;
  for (const part of parts) {
    for (let i = 0; i < part.text.length; i += 4000) {
      const text = part.text.slice(i, i + 4000);
      if (size + text.length > 4000) { await flush(); batch = []; size = 0; }
      batch.push({ ...part, text }); size += text.length;
    }
  }
  await flush();
  return { parts, evidence, rejected, visualAnalysis: "unavailable" };
}

export async function syncMuse(root: string, generate: typeof askOllama = askOllama) {
  const dir = path.join(root, ".automation", "muse");
  const inbox = path.join(dir, "exports");
  const store = path.join(dir, "quarantine");
  for (const d of [inbox, store]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const state = path.join(dir, "progress.json");
  const progress: Progress = fs.existsSync(state) ? JSON.parse(fs.readFileSync(state, "utf8")) : { files: {}, revisions: {} };
  let imported = 0, skipped = 0;
  const errors: string[] = [];
  const files = fs.readdirSync(inbox, { withFileTypes: true }).filter(f => f.isFile() && f.name.endsWith(".json"))
    .map(f => ({ name: f.name, time: fs.statSync(path.join(inbox, f.name)).mtimeMs })).sort((a, b) => a.time - b.time);
  for (const { name } of files) {
    try {
      const raw = await withRetry(async () => {
        const text = fs.readFileSync(path.join(inbox, name), "utf8");
        JSON.parse(text);
        return text;
      }, { delayMs: 100 });
      const digest = hash(raw);
      if (progress.files[name] === digest) continue;
      const data = JSON.parse(raw);
      if (!Array.isArray(data.items) && !Array.isArray(data.videos)) throw Error("缺少 items 或 videos");
      if (data.total != null && data.items && data.total !== data.items.length) throw Error("items 數量不符");
      for (const kind of ["items", "videos"] as const) {
        const rows: Row[] = data[kind] ?? [];
        if (!Array.isArray(rows)) throw Error("需要陣列");
        for (const row of rows) {
          const record = kind === "items" ? convertSocial([row])[0] : convertVideos([{ segments: [], ...row }])[0];
          const original = "sourceUrl" in record ? record.sourceUrl : record.url;
          const url = original ? normalizeUrl(original) : null;
          const id = row.video_id ?? row.id ?? row.post_id ?? row.recordId;
          if (!id && !url) throw Error("缺少 ID 及有效網址");
          const key = hash(JSON.stringify([kind, row.platform, id ?? url]));
          const revision = hash(JSON.stringify({ ...row, url }, (_key, value) =>
            value && typeof value === "object" && !Array.isArray(value)
              ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b))) : value));
          const file = path.join(store, key + "-" + revision + ".json");
          if (fs.existsSync(file)) {
            progress.revisions[key] = revision;
            skipped++;
            continue;
          }
          const video = kind === "videos" ? await analyzeVideo(row, generate) : null;
          save(file, {
            ...record, ...(video ? { hasVerifiableScreenshot: false } : {}), recordId: key, originalId: id ?? null, url, title: row.titleOriginal ?? row.title,
            description: row.description ?? row.summaryOriginal ?? row.summary, metadata: row, video, importedAt: new Date().toISOString()
          });
          progress.revisions[key] = revision;
          save(state, progress);
          imported++;
        }
      }
      progress.files[name] = digest;
      save(state, progress);
    } catch (error) { errors.push(name + " " + String(error)); }
  }
  if (!errors.length) progress.lastSuccess = new Date().toISOString();
  save(state, progress);
  return { mode: "local_exports", imported, skipped, errors, lastSuccess: progress.lastSuccess ?? null };
}
