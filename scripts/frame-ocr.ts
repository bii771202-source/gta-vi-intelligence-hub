import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { frameEvidence, type FrameAnalyzer } from "./muse-sync.ts";
import { validateSpatialCandidates } from "./spatial-extraction.ts";

type Line = { text: string; confidence: number; centerX: number; centerY: number };
const glossary = new Map([["vice city", "罪惡城市"], ["ocean beach", "海洋海灘"], ["leonida", "里奧奈達"]]);

export function interpretMap(lines: Line[]) {
  const usable = lines.filter(l => l.confidence >= 0.8);
  const text = usable.map(l => l.text).join("\n");
  const region = usable.find(l => /^(?:region|district|area)\s*[:：]/i.test(l.text));
  const pin = usable.find(l => /^(?:map marker|map pin|waypoint|marker)\s*[:：]/i.test(l.text));
  if (!region || !pin || !/\bmap\b/i.test(text) || text.length > 400) return null;
  const label = (line: Line) => line.text.split(/[:：]/)[1]?.trim();
  const area = label(region), name = label(pin);
  if (![area, name].every(s => /^[A-Za-z][A-Za-z '.-]{1,70}$/.test(s))) return null;
  const spatial = validateSpatialCandidates([{ field: "mapInfo", value: area, evidenceQuote: text }], text);
  return {
    approximateRegion: area, visibleMapLabel: name, uncertain: true, spatial,
    regionZh: glossary.get(area.toLowerCase()) ?? null, labelZh: glossary.get(name.toLowerCase()) ?? null,
    translationUncertain: true, engine: "Apple Vision OCR", lines
  };
}

export const vision: FrameAnalyzer = {
  async analyze(frame) {
    const result = spawnSync("/usr/bin/swift", [fileURLToPath(new URL("./vision.swift", import.meta.url))],
      { input: frame, timeout: 600000, maxBuffer: 2_000_000 });
    if (result.status !== 0) throw Error("Apple Vision OCR 無法執行 " + String(result.error ?? result.stderr).slice(-500));
    return interpretMap(JSON.parse(result.stdout.toString()));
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
  return { recognized, insufficient, errors };
}
