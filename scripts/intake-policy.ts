import fs from "node:fs";
import path from "node:path";
import { createHash, randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";

export type Plan = { prior?:Record<string,string>; head: string; files: Record<string, string> };
export const batchFile = (root: string) => path.join(root, ".automation", "batch.json");

export function enabled(root: string) {
  const file = path.join(root, ".automation", "release.json");
  if (!fs.existsSync(file) || fs.realpathSync(file) !== file) return false;
  const policy = JSON.parse(fs.readFileSync(file, "utf8"));
  return policy.enabled === true && policy.policy === "validated-intake-v1" && policy.root === root;
}

// Called only after validation, using in-memory values rather than scanning the worktree.
export function recorder(root: string, getBase = () => execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8" }).trim()) {
  if (!enabled(root)) return undefined;
  const base = getBase();
  return (id: string, rows: readonly (readonly [string, unknown])[],prior?:Record<string,string>) => {
    if (!/^intake-[a-z0-9-]+$/.test(id) || !enabled(root)) throw Error("未授權資料");
    const file = batchFile(root);
    const plan: Plan = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { head: base, files: {} };
    if (plan.head !== base) throw Error("批次基準已變更");
    for (const dir of ["raw", "ai", "entries"]) {
      const key = "data/" + dir + "/" + id + ".json";
      const row = rows.find(([name]) => name === path.join(root, key));
      if (!row || plan.files[key]) throw Error("匯入批次衝突");
      plan.files[key] = createHash("sha256").update(JSON.stringify(row[1], null, 2) + "\n").digest("hex");
    }
    if(prior)plan.prior={...plan.prior,...prior};
    const tmp = file + "." + randomUUID();
    fs.writeFileSync(tmp, JSON.stringify(plan), { flag: "wx", mode: 0o600 });
    fs.renameSync(tmp, file);
  };
}
