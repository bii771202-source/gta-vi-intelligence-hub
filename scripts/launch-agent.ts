import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { execFileSync, spawnSync } from "node:child_process";

const action = process.argv[2] ?? "status";
if (process.platform !== "darwin" || !process.getuid) throw Error("需要 macOS");
const label = "com.gta-vi-intelligence-hub";
const domain = "gui/" + process.getuid();
const target = domain + "/" + label;
const file = path.join(os.homedir(), "Library/LaunchAgents", label + ".plist");
const state = path.resolve(".automation");
const loaded = () => spawnSync("/bin/launchctl", ["print", target]).status === 0;
const control = (...args: string[]) => execFileSync("/bin/launchctl", args, { stdio: "inherit" });
function disable() {
  control("disable", target);
  if (loaded()) control("bootout", target);
}
switch (action) {
  case "verify":
  case "install": {
    const minutes = Number(process.argv[3] ?? 60);
    if (!Number.isSafeInteger(minutes) || minutes < 1 || minutes > 35791394) throw Error("請指定有效分鐘數");
    for (const name of ["node", "npm", "ollama"]) {
      const bin = "/usr/local/bin/" + name;
      fs.accessSync(bin, fs.constants.X_OK);
      console.log(name, fs.realpathSync(bin));
    }
    fs.mkdirSync(state, { recursive: true });
    const root = process.cwd().replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
    const xml = fs.readFileSync("automation/" + label + ".plist", "utf8")
      .replaceAll("__ROOT__", () => root).replace("<integer>3600</integer>", "<integer>" + minutes * 60 + "</integer>");
    const rendered = path.join(state, label + ".plist");
    fs.writeFileSync(rendered, xml, { mode: 0o600 });
    execFileSync("/usr/bin/plutil", ["-lint", rendered], { stdio: "inherit" });
    if (action === "install") {
      if (loaded() || fs.existsSync(file)) throw Error("已存在，請先確認並移除舊設定");
      fs.mkdirSync(path.dirname(file), { recursive: true });
      control("disable", target);
      fs.copyFileSync(rendered, file, fs.constants.COPYFILE_EXCL);
    }
    break;
  }
  case "enable":
    fs.accessSync(file);
    control("enable", target);
    if (!loaded()) control("bootstrap", domain, file);
    break;
  case "disable": disable(); break;
  case "remove":
    if (fs.existsSync(file)) {
      if (!fs.readFileSync(file, "utf8").includes("<string>automation:run</string>")) throw Error("非本專案設定");
      disable();
      fs.unlinkSync(file);
    }
    break;
  case "status": console.log({ installed: fs.existsSync(file), loaded: loaded() }); break;
  default: throw Error("verify | install | enable | disable | remove | status");
}
