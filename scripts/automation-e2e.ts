import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";

const project = process.cwd();
const root = fs.mkdtempSync(path.join(fs.realpathSync(os.tmpdir()), "gta-local-e2e-"));
console.log(root);
for (const name of ["CHANGELOG.md", "src", "public", "content", "scripts", "package.json", "next.config.ts", "postcss.config.mjs", "tsconfig.json", "data/human", "data/entries", "data/ai", "data/raw", ...fs.readdirSync("data").filter(n => n.endsWith(".json")).map(n => "data/" + n)]) {
  fs.cpSync(name, path.join(root, name), { recursive: true });
}
fs.symlinkSync(path.join(project, "node_modules"), path.join(root, "node_modules"), "dir");
process.chdir(root);
const { runLocalAutomation, defaultAutomationDependencies: defaults } = await import("./automation-runner.ts");
const { runOllamaIntake } = await import("./ollama-intake-runner.ts");
const { askOllama } = await import("./ollama-intake.ts");
const { getSources, getPublicEntries } = await import("../src/lib/data.ts");
const { buildSiteDocs } = await import("../src/lib/siteIndex.ts");
const { searchDocs } = await import("../src/lib/search.ts");
const { INBOX, findDuplicate } = await import("./lib.ts");
assert.equal(INBOX, path.join(root, "data/inbox"));
fs.mkdirSync(INBOX, { recursive: true });
function put(name: string) {
  fs.writeFileSync(path.join(INBOX, name + ".json"), JSON.stringify({ url: "https://mmoculture.com/" + name, titleOriginal: name, sourceId: "mmoculture", retrievedAt: "2026-12-16" }));
}
const body = "This synthetic test article is not a real game source and must never be saved or published. In this synthetic scenario, the town of QA Harbor-71 is located in the fictional region Testland-92. A map marker labelled QA Harbor-71 appears on the fictional test map. This text exists only to validate the local model output and exact-quote gate. ".repeat(3);
put("synthetic");
let id = "";
const commands: string[] = [];
const deps = {
  ...defaults, root, discovery:undefined, localVideo:undefined, publish: undefined, syncMuse: undefined, runFeeds: async () => [], latestDeployment: async () => null,
  runIntake: async () => {
    const results = await runOllamaIntake({
      root, inbox: INBOX, processed: path.join(INBOX, "processed"), quarantine: path.join(INBOX, "quarantine"), sources: getSources(), findDuplicate,
      today: () => "2026-12-16",
      fetchArticle: async (url) => ({ url, title: url.endsWith("synthetic") ? "Synthetic GTA VI spatial extraction test" : url.split("/").pop()!, content: url.endsWith("synthetic") ? body : "Text without any location. ".repeat(30) }),
      generate: async (title, text, ref) => title.startsWith("Synthetic") ? askOllama(title, text, ref) : { spatialCandidates: title === "empty" ? [] : [{ field: "locations", value: "Ghost", evidenceQuote: "in Ghost" }] }
    });
    console.log(results);
    id ||= results.find(r => r.id)?.id ?? "";
    return results;
  },
  command: async (_name: string, args: string[]) => {
    commands.push(args[1]);
    if (args[1] === "build") {
      execFileSync(process.execPath, ["node_modules/next/dist/bin/next", "build", "--webpack"], { stdio: "inherit" });
      execFileSync(process.execPath, ["--import", "tsx", "scripts/verify-static-export.ts"], { stdio: "inherit" });
    } else execFileSync(process.execPath, ["--import", "tsx", "scripts/validate-data.ts"], { stdio: "inherit" });
    return "";
  }
};
const first = await runLocalAutomation(deps);
assert.ok(id && first.lastRun.build === "success");
assert.ok(fs.readFileSync("out/intel/" + id + "/index.html", "utf8").includes("QA Harbor-71"));
assert.ok(fs.readFileSync("out/search/index.html", "utf8").includes(id));
assert.ok(searchDocs(buildSiteDocs(getPublicEntries(), []), "QA Harbor-71").some(d => d.id === id));
for (const n of ["synthetic", "empty", "fiction"]) put(n);
const second = await runLocalAutomation(deps);
assert.deepEqual(commands, ["build", "validate"]);
assert.equal((second.lastRun.analysis as { duplicates: number }).duplicates, 1);
assert.equal((second.lastRun.analysis as { quarantined: number }).quarantined, 3);
assert.ok(JSON.stringify(second.lastRun).includes("引句不在原文"));
assert.ok(JSON.stringify(second.lastRun).includes("原文沒有可驗證"));
console.log("E2E OK", id);
