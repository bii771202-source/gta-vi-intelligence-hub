import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

type Chapter = { title: string; start: number };
type Caption = { text: string; start: number };
type Cursor = { version: string; next: number; done: boolean; chapters: Chapter[]; captions: Caption[]; metadata?: string };
function store(file: string, value: unknown) {
  const tmp = file + "." + randomUUID();
  fs.writeFileSync(tmp, JSON.stringify(value), { flag: "wx", mode: 0o600 });
  fs.renameSync(tmp, file);
}

// Restrict decoding to one bounded batch. Frames enter the existing Vision queue.
export function scanLocalVideo(root: string) {
  const base = path.join(root, ".automation/muse");
  const dir = path.join(base, "videos"), frames = path.join(base, "frames"), exports = path.join(base, "exports");
  for (const d of [dir, frames, exports]) fs.mkdirSync(d, { recursive: true, mode: 0o700 });
  const files = fs.readdirSync(dir, { withFileTypes: true }).filter(f => f.isFile()).map(f => f.name).sort();
  let sampled = 0, imported = 0;
  const errors: string[] = [];
  for (const file of files) {
    const match = /^([A-Za-z0-9_-]{1,80})\.(mp4|mov|m4v)$/i.exec(file);
    if (!match) continue;
    try {
      const id = match[1], input = path.join(dir, file);
      const stat = fs.statSync(input);
      const version = file + "-" + stat.size + "-" + stat.mtimeMs;
      const checkpoint = path.join(dir, "." + id + ".progress.json");
      const state: Cursor = fs.existsSync(checkpoint) ? JSON.parse(fs.readFileSync(checkpoint, "utf8")) :
        { version, next: 0, done: false, chapters: [], captions: [] };
      if (state.version !== version) throw Error("影片 ID 已使用，請以新的 ID 保存新版");
      if (!state.done && !sampled) {
        const staging = fs.mkdtempSync(path.join(dir, ".extract-"));
        try {
          const run = spawnSync("/usr/bin/swift", [fileURLToPath(new URL("./local-video.swift", import.meta.url)), input, staging, String(state.next)],
            { encoding: "utf8", timeout: 180000, maxBuffer: 2000000 });
          if (run.status !== 0) throw Error("AVFoundation 無法解碼影片 " + String(run.error ?? run.stderr).slice(-300));
          const batch = JSON.parse(run.stdout) as { frames: number[]; chapters: Chapter[]; captions: Caption[]; done: boolean };
          if (state.next === 0) { state.chapters = batch.chapters; state.captions = batch.captions; }
          for (const ms of batch.frames) {
            const target = path.join(frames, id + "--" + ms + ".jpg");
            const bytes = fs.readFileSync(path.join(staging, ms + ".jpg"));
            if (fs.existsSync(target)) {
              if (!fs.readFileSync(target).equals(bytes)) throw Error("影格檔案衝突");
            } else fs.writeFileSync(target, bytes, { flag: "wx", mode: 0o600 });
            sampled++;
          }
          state.done = batch.done;
          state.next += 30;
          store(checkpoint, state);
        } finally { fs.rmSync(staging, { recursive: true, force: true }); }
      }
      const sidecar = [id + ".vtt", id + ".srt"].find(n => files.includes(n));
      if (!sidecar && !state.chapters.length && !state.captions.length) continue;
      if (sidecar && fs.statSync(path.join(dir, sidecar)).size > 1024 * 1024) throw Error("字幕超過 1 MiB");
      const subtitles = sidecar ? fs.readFileSync(path.join(dir, sidecar), "utf8") : state.captions;
      const data = { videos: [{ video_id: id, titleOriginal: id, localFile: file, chapters: state.chapters, subtitles }] };
      const key = createHash("sha256").update(JSON.stringify(data)).digest("hex");
      if (key === state.metadata) continue;
      const target = path.join(exports, "local-" + key + ".json");
      if (!fs.existsSync(target)) store(target, data);
      state.metadata = key;
      store(checkpoint, state);
      imported++;
    } catch (error) { errors.push(file + " " + String(error)); }
  }
  return { sampled, imported, errors };
}
