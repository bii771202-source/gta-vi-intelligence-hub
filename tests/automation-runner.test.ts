import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test, { type TestContext } from "node:test";
import { runLocalAutomation, type AutomationDependencies } from "../scripts/automation-runner.ts";

function fixture(t: TestContext) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "auto-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const commands: string[] = [];
  const deps: AutomationDependencies = {
    root,
    now: () => new Date().toISOString(),
    runFeeds: async () => [],
    checkModel: async () => {},
    runIntake: async () => [],
    command: async (name, args) => {
      commands.push([name, ...args].join(" "));
      return "";
    },
    latestDeployment: async () => ({ status: "success" }),
  };
  return { deps, commands, state: path.join(root, ".automation") };
}

test("空佇列只驗證，狀態寫入期間禁止重入", async (t) => {
  const { deps, state, commands } = fixture(t);
  deps.latestDeployment = async () => {
    await assert.rejects(runLocalAutomation(deps), /已在執行/);
    return { status: "success" };
  };
  const status = await runLocalAutomation(deps);
  assert.deepEqual(status.deployment, { status: "success" });
  assert.deepEqual(commands, ["npm run validate"]);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(state, "status.json"), "utf8")), status);
  assert.equal(fs.existsSync(path.join(state, "run.lock")), false);
});

test("模型不可用時保留佇列，部署查詢失敗不遮蔽原因", async (t) => {
  const { deps, commands } = fixture(t);
  deps.checkModel = async () => { throw Error("offline"); };
  deps.runIntake = async () => { throw Error("unexpected intake"); };
  deps.latestDeployment = async () => { throw Error("network"); };
  const status = await runLocalAutomation(deps);
  assert.equal(status.lastRun.error, "offline");
  assert.deepEqual(commands, []);
});

test("建置失敗後即使沒有新資料仍會重建一次", async (t) => {
  const { deps, commands } = fixture(t);
  deps.runIntake = async () => [{ name: "a.json", status: "processed", id: "a" }];
  const command = deps.command;
  deps.command = async () => { throw Error("failed build"); };
  assert.equal((await runLocalAutomation(deps)).lastRun.build, "failed");
  deps.runIntake = async () => [];
  deps.command = command;
  assert.equal((await runLocalAutomation(deps)).lastRun.build, "success");
  await runLocalAutomation(deps);
  assert.deepEqual(commands, ["npm run build", "npm run validate"]);
});
