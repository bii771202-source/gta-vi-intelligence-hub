import { ocrPlace, place } from "../src/lib/places.ts";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { frameEvidence, type FrameAnalyzer } from "./muse-sync.ts";
import { validateSpatialCandidates } from "./spatial-extraction.ts";

type Line = { text: string; confidence: number; centerX: number; centerY: number };
export function interpretMap(lines: Line[]) {
  const usable = lines.filter(l => l.confidence >= 0.8).map(l => l.text.normalize("NFKC").replace(/\s+/g, " ").trim());
  const region = usable.filter(t => /^(region|district|area)\s*:/i.test(t));
  const pin = usable.filter(t => /^(map marker|map pin|waypoint|marker)\s*:/i.test(t));
  if (region.length !== 1 || pin.length !== 1 || !usable.some(t => /^map(?:$| marker:| pin:)/i.test(t))) return null;
  const label = (text: string) => text.slice(text.indexOf(":") + 1).trim();
  const rawArea = label(region[0]), rawName = label(pin[0]);
  const area = ocrPlace(rawArea), name = ocrPlace(rawName);
  if (!area || !name) return null;
  const quote = lines.filter(l => l.confidence >= 0.8).map(l => l.text).join("\n");
  if (quote.length > 400 || !quote.includes(rawArea)) return null;
  const spatial = validateSpatialCandidates([{ field: "mapInfo", value: rawArea, evidenceQuote: quote }], quote);
  return {
    approximateRegion: area.english, visibleMapLabel: name.english, uncertain: true, spatial,
    regionZh: area.zh, labelZh: name.zh, ocrLabels: [rawArea, rawName],
    translationUncertain: true, engine: "Apple Vision OCR", lines
  };
}

export function readVisionLines(frame: Uint8Array): Line[] {
    const result = spawnSync("/usr/bin/swift", [fileURLToPath(new URL("./vision.swift", import.meta.url))],
      { input: frame, timeout: 600000, maxBuffer: 2_000_000 });
    if (result.status !== 0) throw Error("Apple Vision OCR 無法執行 " + String(result.error ?? result.stderr).slice(-500));
    return JSON.parse(result.stdout.toString());
}

export const vision: FrameAnalyzer = {
  async analyze(frame) {
    return interpretMap(readVisionLines(frame));
  }
};

// The user supplies frames separately. JSON fields and remote links never select image files.
export async function scanFrames(root: string, adapter = vision) {
  const dir = path.join(root, ".automation/muse/frames");
  const out = path.join(root, ".automation/muse/frame-quarantine");
  for (const folder of [dir, out]) fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
  let recognized = 0, insufficient = 0;
  const errors: string[] = [];
  for (const file of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!file.isFile() || !/\.(png|jpe?g)$/i.test(file.name)) continue;
    try {
      const match = /^([a-z0-9_-]+)--(\d+)\.(png|jpe?g)$/i.exec(file.name);
      const source = path.join(dir, file.name);
      if (fs.statSync(source).size > 16 * 1024 * 1024) throw Error("影像超過 16 MiB");
      const frame = fs.readFileSync(source);
      const hash = createHash("sha256").update(frame).digest("hex");
      const target = path.join(out, createHash("sha256").update(file.name + hash).digest("hex") + ".json");
      if (fs.existsSync(target)) continue;
      const evidence = await frameEvidence(adapter, frame, Number(match?.[2] ?? 0));
      const record = {
        ...evidence, origin: match ? "user_supplied_frame" : "user_supplied_image",
        source: file.name, videoId: match?.[1] ?? null, timestampMs: match ? Number(match[2]) : null,
        frameHash: hash, disposition: "quarantined", reason: evidence ? null : "insufficient_visual_evidence"
      };
      fs.writeFileSync(target + ".tmp", JSON.stringify(record, null, 2), { mode: 0o600 });
      fs.renameSync(target + ".tmp", target);
      if (evidence) recognized++; else insufficient++;
    } catch (error) { errors.push(file.name + " " + String(error)); }
  }
  if (fs.readdirSync(out).some(f => f.endsWith(".json"))) mergeFrames(path.dirname(out), out);
  return { recognized, insufficient, errors };
}

function cueMs(value: string) {
  const parts = value.trim().replace(",", ".").split(":");
  if (!/^(?:\d+:)?\d{1,2}:\d{2}(?:\.\d+)?$/.test(value.trim().replace(",", "."))) return NaN;
  return Math.round(parts.reduce((s, n) => s * 60 + Number(n), 0) * 1000);
}

type Cue = { kind: string; timestamp: unknown; text: string };
function overlaps(cue: Cue, ms: number) {
  if (!["subtitles", "captions"].includes(cue.kind)) return false;
  if (typeof cue.timestamp === "number") return Math.abs(cue.timestamp * 1000 - ms) <= 1000;
  if (typeof cue.timestamp !== "string") return false;
  const [start, end] = cue.timestamp.split("-->");
  const from = cueMs(start);
  return end ? from <= ms && ms < cueMs(end.trim().split(/\s/)[0]) : Math.abs(from - ms) <= 1000;
}

// Rebuild a private view from immutable frames and only the latest export revisions.
function mergeFrames(dir: string, out: string) {
  const subtitles = new Map<string, Cue[]>();
  const state = path.join(dir, "progress.json");
  if (fs.existsSync(state)) {
    const progress = JSON.parse(fs.readFileSync(state, "utf8"));
    for (const [id, rev] of Object.entries(progress.revisions)) {
      const file = id + "-" + rev + ".json";
      if (!/^[a-f0-9]{64}-[a-f0-9]{64}\.json$/.test(file)) continue;
      const row = JSON.parse(fs.readFileSync(path.join(dir, "quarantine", file), "utf8"));
      if (row.originalId != null && row.video) subtitles.set(String(row.originalId), row.video.parts);
    }
  }
  const groups = new Map<string, { videoId: string; region: string; marker: string; frames: { timestampMs: number; frameHash: string; captions: Cue[] }[] }>();
  for (const file of fs.readdirSync(out).filter(f => f.endsWith(".json")).sort()) {
    const frame = JSON.parse(fs.readFileSync(path.join(out, file), "utf8"));
    if (frame.origin !== "user_supplied_frame" || !frame.videoId || !frame.spatial?.length || frame.reason) continue;
    const region = place(frame.approximateRegion)?.english;
    const marker = place(frame.visibleMapLabel)?.english;
    if (!region || !marker) continue;
    const { videoId, timestampMs, frameHash } = frame;
    const key = JSON.stringify([videoId, region, marker]);
    if (!groups.has(key)) groups.set(key, { videoId, region, marker, frames: [] });
    const { frames } = groups.get(key)!;
    if (frames.some(f => f.frameHash === frameHash && f.timestampMs === timestampMs)) continue;
    frames.push({ timestampMs, frameHash, captions: (subtitles.get(videoId) ?? []).filter(c => overlaps(c, timestampMs)) });
  }
  for (const g of groups.values()) g.frames.sort((a, b) => a.timestampMs - b.timestampMs);
  const file = path.join(dir, "frame-groups.json");
  const json = JSON.stringify({ disposition: "quarantined", groups: [...groups.values()] }, null, 2);
  if (fs.existsSync(file) && fs.readFileSync(file, "utf8") === json) return;
  fs.writeFileSync(file + ".tmp", json, { mode: 0o600 });
  fs.renameSync(file + ".tmp", file);
}
