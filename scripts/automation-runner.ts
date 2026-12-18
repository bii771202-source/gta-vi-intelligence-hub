import { social } from "./social.ts";
import { syncPhone } from "./github-inbox.ts";
import { guideDiscovery } from "./guide-discovery.ts";
import { discover, cachedArticle } from "./discovery.ts";
import { scanLocalVideo } from "./local-video.ts";
import { scanFrames } from "./frame-ocr.ts";
import { recorder, enabled } from "./intake-policy.ts";
import os from "node:os";
import { release as releasePages } from "./pages-release.ts";
import { syncMuse } from "./muse-sync.ts";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

import { getSources } from "../src/lib/data.ts";
import { fetchArticle } from "./article.ts";
import { findDuplicate, INBOX } from "./lib.ts";
import { runImportFeed } from "./import-feed.ts";
import { runOllamaIntake, type OllamaIntakeResult } from "./ollama-intake-runner.ts";
import { askOllama, checkOllamaModel } from "./ollama-intake.ts";
import type { FeedImportResult } from "./import-feed-core.ts";

const LABEL = "com.gta-vi-intelligence-hub";
const MAX_BUFFER = 8 * 1024 * 1024;

export interface AutomationDependencies {
  root: string;
  discovery?(): Promise<Awaited<ReturnType<typeof discover>>>;
  localVideo?(): ReturnType<typeof scanLocalVideo>;
  scanFrames?(): Promise<Awaited<ReturnType<typeof scanFrames>>>;
  syncMuse?(): Promise<Awaited<ReturnType<typeof syncMuse>>>;
  publish?(): Promise<Awaited<ReturnType<typeof releasePages>>>;
  runFeeds(): Promise<FeedImportResult[]>;
  checkModel(): Promise<void>;
  runIntake(): Promise<OllamaIntakeResult[]>;
  command(command: string, args: string[]): Promise<string>;
  now(): string;
  latestDeployment(previous: unknown): Promise<unknown>;
}

interface LocalStatus {
  version: 1;
  updatedAt: string;
  lastRun: Record<string, unknown>;
  deployment: unknown;
  schedule: Record<string, unknown>;
}

function readStatus(file: string): LocalStatus | null {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8")) as LocalStatus;
  } catch {
    return null;
  }
}

function scheduleState(root: string): Record<string, unknown> {
  const plist = path.join(root, "automation", `${LABEL}.plist`);
  const configured = fs.existsSync(plist);
  if (process.platform !== "darwin" || !process.getuid) {
    return { configured, installed: false, active: false, reason: "launchd is available only on macOS" };
  }
  try {
    const result = spawnSync("launchctl", ["print", `gui/${process.getuid()}/${LABEL}`], {
      encoding: "utf8",
      timeout: 2_000,
    });
    return {
      configured,
      installed: fs.existsSync(path.join(os.homedir(), "Library/LaunchAgents", LABEL + ".plist")),
      loaded: result.status === 0,
      active: result.status === 0 && /state = running/.test(result.stdout),
    };
  } catch {
    return { configured, installed: false, active: false, reason: "launchctl status unavailable" };
  }
}

async function acquireLock(lockFile: string): Promise<() => void> {
  fs.mkdirSync(path.dirname(lockFile), { recursive: true });
  try {
    fs.writeFileSync(lockFile, JSON.stringify({ pid: process.pid, startedAt: new Date().toISOString() }), { flag: "wx" });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    let owner: { pid?: number };
    try {
      owner = JSON.parse(fs.readFileSync(lockFile, "utf8")) as { pid?: number };
    } catch {
      throw new Error("自動流程 lock 檔格式無效；保留現況以避免同時執行。請先確認沒有執行程序再人工處理。");
    }
    if (!Number.isInteger(owner.pid) || !owner.pid || owner.pid < 1) {
      throw new Error("自動流程 lock 缺少有效 PID；保留現況以避免同時執行。");
    }
    try {
      process.kill(owner.pid, 0);
      throw new Error(`自動流程已在執行（PID ${owner.pid}）；本次略過。`);
    } catch (checkError) {
      if ((checkError as NodeJS.ErrnoException).code !== "ESRCH") throw checkError;
    }
    fs.unlinkSync(lockFile);
    return acquireLock(lockFile);
  }
  return () => {
    try {
      const owner = JSON.parse(fs.readFileSync(lockFile, "utf8")) as { pid?: number };
      if (owner.pid === process.pid) fs.unlinkSync(lockFile);
    } catch {
      // Lock 已被移除或損毀時不刪除其他程序的檔案。
    }
  };
}

function runCommand(command: string, args: string[], cwd: string): Promise<string> {
  return new Promise((resolve, reject) => {
    import("node:child_process").then(({ execFile }) => {
      const env = {
        ...process.env, GIT_TERMINAL_PROMPT: "0",
        ...(command === "npm" && args[1] === "check" ? { NEXT_PUBLIC_BASE_PATH: "/gta-vi-intelligence-hub" } : {})
      };
      execFile(command, args, { cwd, env, timeout: 10 * 60_000, maxBuffer: MAX_BUFFER }, (error, stdout, stderr) => {
        if (error) {
          if (command === "git") return reject(new Error("Git " + args[0] + " 失敗，請檢查本機權限及分支狀態"));
          reject(new Error(`${command} ${args.join(" ")} 失敗：${String(stderr || stdout).slice(-4_000)}`));
        } else resolve(String(stdout));
      });
    }).catch(reject);
  });
}

async function latestGitHubDeployment(previous: unknown): Promise<unknown> {
  const checkedAt = new Date().toISOString();
  try {
    const response = await fetch(
      "https://api.github.com/repos/bii771202-source/gta-vi-intelligence-hub/actions/workflows/deploy.yml/runs?branch=main&per_page=1",
      { headers: { accept: "application/vnd.github+json", "user-agent": "gta-vi-intelligence-hub-local-status" }, signal: AbortSignal.timeout(8_000) },
    );
    if (!response.ok) throw new Error(`GitHub API HTTP ${response.status}`);
    const result = await response.json() as { workflow_runs?: { status?: string; conclusion?: string | null; html_url?: string; head_sha?: string; created_at?: string; updated_at?: string }[] };
    const run = result.workflow_runs?.[0];
    if (!run) return { checkedAt, status: "no_workflow_run", previous };
    return {
      checkedAt,
      status: run.status === "completed" ? run.conclusion : run.status,
      headSha: run.head_sha,
      createdAt: run.created_at,
      updatedAt: run.updated_at,
      url: run.html_url,
    };
  } catch (error) {
    return {
      checkedAt,
      status: "unavailable",
      error: error instanceof Error ? error.message : String(error),
      previous,
    };
  }
}

export const defaultAutomationDependencies: AutomationDependencies = {
  root: process.cwd(),
  discovery: async () => {
    const guides=await guideDiscovery(process.cwd()).catch(()=>[{result:"guide state unavailable"}]);
    return {...await discover(process.cwd()),guides};
  },
  localVideo: () => scanLocalVideo(process.cwd()),
  scanFrames: () => scanFrames(process.cwd()),
  syncMuse: () => syncMuse(process.cwd()),
  publish: () => releasePages(process.cwd(), (name, args) => runCommand(name, args, process.cwd())),
  runFeeds: runImportFeed,
  checkModel: checkOllamaModel,
  runIntake: () => runOllamaIntake({
    root: process.cwd(),
    inbox: INBOX,
    processed: path.join(INBOX, "processed"),
    quarantine: path.join(INBOX, "quarantine"),
    sources: getSources(),
    findDuplicate,
    fetchArticle: async (url, note) => (note === "discovery:gta-guide" || note === "discovery:guide") ? cachedArticle(process.cwd(), url) : fetchArticle(url),
    recordBatch: recorder(process.cwd()),
    generate: askOllama,
    today: () => new Date().toISOString().slice(0, 10),
  }),
  command: (command, args) => runCommand(command, args, process.cwd()),
  now: () => new Date().toISOString(),
  latestDeployment: latestGitHubDeployment,
};

function intakeStats(results: OllamaIntakeResult[]) {
  const duplicates = results.filter((result) => result.status === "quarantined" && /重複情報/.test(result.reason ?? "")).length;
  const quarantined = results.length - results.filter((result) => result.status === "processed").length;
  return {
    received: results.length,
    analyzed: results.length,
    duplicates,
    quarantined,
    published: results.filter((result) => result.status === "processed").length,
    errors: results.filter((result) => result.status === "quarantined").map(({ name, reason }) => ({ name, reason })),
  };
}

export async function runLocalAutomation(
  dependencies: AutomationDependencies = defaultAutomationDependencies,
): Promise<LocalStatus> {
  const stateDir = path.join(dependencies.root, ".automation");
  const statusFile = path.join(stateDir, "status.json");
  const lockFile = path.join(stateDir, "run.lock");
  const release = await acquireLock(lockFile);
  try {
    return await runLocked(dependencies, stateDir, statusFile);
  } finally {
    release();
  }
}

async function runLocked(dependencies: AutomationDependencies, stateDir: string, statusFile: string): Promise<LocalStatus> {
  const previous = readStatus(statusFile);
  const pending = path.join(stateDir, "build.pending");
  const startedAt = dependencies.now();
  let feeds: FeedImportResult[] = [];
  let analysis = { received: 0, analyzed: 0, duplicates: 0, quarantined: 0, published: 0, errors: [] as { name: string; reason?: string }[] };
  let error: string | null = null;
  let socialInbox, githubInbox, muse, publication, frames, discovery, localVideo;
  const isolatedErrors: string[] = [];
  async function isolated<T>(name: string, task?: () => T | Promise<T>) {
    try { return await task?.(); }
    catch (error) { isolatedErrors.push(name + " " + String(error)); }
  }
  let build = "skipped_no_published_data_change";
  try {
    if (!fs.existsSync(path.join(stateDir, "pages.pending.json")) &&
      !fs.existsSync(path.join(stateDir, "batch.json")) &&
      fs.existsSync(path.join(stateDir, "discovery.enabled")) &&
      !(fs.existsSync(path.join(dependencies.root, "data/inbox")) &&
        fs.readdirSync(path.join(dependencies.root, "data/inbox")).some(f => f.endsWith(".json")))) {
      discovery = await isolated("discovery", dependencies.discovery);
    }
    if (fs.existsSync(path.join(stateDir, "github-inbox.enabled"))) {
      githubInbox = syncPhone(dependencies.root);
      if (githubInbox.error) isolatedErrors.push("GitHub Inbox " + githubInbox.error);
    }
    localVideo = await isolated("video", dependencies.localVideo);
    muse = await isolated("Muse", dependencies.syncMuse);
    frames = await isolated("OCR", dependencies.scanFrames);
    if (githubInbox) socialInbox = await isolated("social", () => social(dependencies.root).catch(() => { throw Error("social storage"); }));
    feeds = await isolated("feeds", () => dependencies.runFeeds()) ?? [];
    for (const feed of feeds) if (feed.error) isolatedErrors.push(feed.name + " " + feed.error);
    if (!fs.existsSync(path.join(stateDir, "pages.pending.json"))) {
      await dependencies.checkModel();
      analysis = intakeStats(await dependencies.runIntake());
    }
    if (analysis.published > 0) fs.writeFileSync(pending, startedAt);
    if (dependencies.publish) {
      try {
        publication = await dependencies.publish();
      } catch (cause) {
        publication = { state: "failed", error: String(cause) };
        if (fs.existsSync(pending)) build = "pending";
        throw cause;
      }
    }
    if (publication?.state === "submitted") {
      if (fs.existsSync(pending)) fs.unlinkSync(pending);
      build = "success";
    } else if (fs.existsSync(pending)) {
      build = "failed";
      await dependencies.command("npm", ["run", "build"]);
      fs.unlinkSync(pending);
      build = "success";
    } else {
      build = "validation_failed";
      await dependencies.command("npm", ["run", "validate"]);
      build = "not_needed_no_formal_data_change";
    }
    const errors = [...isolatedErrors, ...(discovery?.error ? [discovery.error] : []), ...(localVideo?.errors ?? []), ...(muse?.errors ?? []), ...(frames?.errors ?? [])];
    if (errors.length) throw Error(errors.join("; "));
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }

  const prior = previous?.deployment;
  const lastKnown = prior && typeof prior === "object" && "previous" in prior ? prior.previous : prior;
  let deployment: unknown;
  try {
    deployment = await dependencies.latestDeployment(lastKnown);
  } catch (cause) {
    deployment = { status: "unavailable", error: String(cause), previous: lastKnown };
  }
  const feedStats = {
    sources: feeds.length,
    added: feeds.reduce((total, feed) => total + feed.added, 0),
    duplicates: feeds.reduce((total, feed) => total + feed.duplicates, 0),
    errors: feeds.filter((feed) => feed.error).map(({ name, error: reason }) => ({ name, reason })),
  };
  const status: LocalStatus = {
    version: 1,
    updatedAt: dependencies.now(),
    lastRun: {
      startedAt,
      completedAt: dependencies.now(),
      result: error ? "failed" : "success",
      sources: feedStats,
      socialInbox: socialInbox ?? null,
      githubInbox: githubInbox ?? null,
      discovery: discovery ?? null,
      localVideo: localVideo ?? null,
      frames: frames ?? null,
      muse: muse ?? null,
      publication: publication ?? null,
      analysis,
      build,
      error,
    },
    deployment,
    schedule: scheduleState(dependencies.root),
  };
  fs.mkdirSync(stateDir, { recursive: true });
  const temp = `${statusFile}.tmp-${process.pid}`;
  fs.writeFileSync(temp, `${JSON.stringify(status, null, 2)}\n`, { flag: "wx", mode: 0o600 });
  fs.renameSync(temp, statusFile);
  fs.appendFileSync(path.join(stateDir, "automation.log"), `${JSON.stringify(status.lastRun)}\n`, { mode: 0o600 });
  console.log(JSON.stringify(status, null, 2));

  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  if (process.argv[2] === "--status") {
    const status = readStatus(path.join(process.cwd(), ".automation", "status.json"));
    console.log(JSON.stringify({ ...status, remoteWrites: enabled(process.cwd()), lastRun: status?.lastRun ?? null, schedule: scheduleState(process.cwd()) }, null, 2));
  } else if (process.argv.length > 2) {
    console.error("Usage: automation-runner.ts [--status]");
    process.exitCode = 1;
  } else runLocalAutomation().then((status) => {
    if (status.lastRun.result === "failed") process.exitCode = 1;
  }).catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
