#!/usr/bin/env node
// Install, update or remove the 工作索引 (work-indexs) Paseo plugin on this machine's daemon.
//
//   node work-indexs.mjs status
//   node work-indexs.mjs install   [--ref vX.Y.Z] [--yes]
//   node work-indexs.mjs update    [--ref vX.Y.Z] [--yes]
//   node work-indexs.mjs switch    [--ref vX.Y.Z] [--yes]   # move a directory/other-source install to GitHub
//   node work-indexs.mjs uninstall [--yes]
//   node work-indexs.mjs backup
//   Common: --home <PASEO_HOME>   (default ~/.paseo)
//
// Without --yes, changing commands only print what they would do. Anything that can delete the
// plugin's data backs it up first.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const PLUGIN_ID = "work-indexs";
const REPO = "yekong800/work-indexs";
const SOURCE = `github:${REPO}`;
/** Updated by the release script; used when GitHub tags cannot be listed. */
const DEFAULT_REF = "v0.4.6";
const MIN_PASEO = [0, 15, 0];

const argv = process.argv.slice(2);
const cmd = argv.find((a) => !a.startsWith("--")) ?? "status";
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const yes = flag("yes");
const home = opt("home") ?? process.env.PASEO_HOME ?? join(homedir(), ".paseo");
const homeArgs = opt("home") ? ["--home", home] : [];
const env = { ...process.env, ...(opt("home") ? { PASEO_HOME: home } : {}) };

const say = (s) => console.log(s);
const fail = (s) => { console.error(`✗ ${s}`); process.exit(1); };
const NETWORK = /SSL_ERROR_SYSCALL|SSL_connect|Could not resolve host|timed out|Connection reset|unable to access|ECONNRESET|ETIMEDOUT/i;
const sleep = (s) => execFileSync("sleep", [String(s)]);
/** Runs a command; network failures (common when reaching GitHub) are retried up to 3 times. */
const run = (bin, args, { quiet = false, unchanged = false } = {}) => {
  let last = "";
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return execFileSync(bin, args, { env, stdio: ["ignore", "pipe", "pipe"], timeout: 180_000 }).toString().trim();
    } catch (e) {
      last = (e.stderr ?? "").toString().trim() || e.message;
      if (!NETWORK.test(last) || attempt === 3) break;
      console.log(`· 连接 GitHub 失败，${attempt * 3} 秒后重试（${attempt}/2）`);
      sleep(attempt * 3);
    }
  }
  if (quiet) return null;
  const hint = NETWORK.test(last) ? "\n这是网络问题：这台机器暂时连不上 GitHub，稍后再试。" : "";
  fail(`${bin} ${args.join(" ")} 失败：\n${last}${hint}${unchanged ? "\n插件仍是原来的版本，数据没有改动。" : ""}`);
};

function paseoVersion() {
  const out = run("paseo", ["--version"], { quiet: true });
  if (!out) fail("找不到 paseo 命令。请在运行 Paseo Daemon 的那台机器上执行，并确认 paseo 在 PATH 里。");
  const m = out.match(/(\d+)\.(\d+)\.(\d+)/);
  if (!m) fail(`无法识别 paseo 版本：${out}`);
  const v = m.slice(1, 4).map(Number);
  const ok = v[0] > MIN_PASEO[0] || (v[0] === MIN_PASEO[0] && (v[1] > MIN_PASEO[1] || (v[1] === MIN_PASEO[1] && v[2] >= MIN_PASEO[2])));
  return { text: m[0], ok };
}

function installed() {
  const out = run("paseo", ["plugin", "ls", "--json", ...homeArgs], { quiet: true });
  if (out === null) fail("读取插件列表失败。请确认 Paseo Daemon 正在运行（paseo daemon status）。");
  let list;
  try { list = JSON.parse(out); } catch { fail("插件列表不是有效的 JSON。"); }
  if (!Array.isArray(list)) list = list.plugins ?? [];
  const p = list.find((x) => x.id === PLUGIN_ID);
  if (!p) return null;
  const remote = p.remote ?? p.installation?.identity?.remote ?? null;
  const fromGitHub = (p.source ?? p.installation?.identity?.kind) === "git" && typeof remote === "string" && remote.replace(/\.git$/, "").endsWith(`github.com/${REPO}`);
  const source = p.source ?? p.installation?.identity?.kind ?? (remote ? "git" : "directory");
  return { status: p.status, source: source === "directory" ? `目录 ${p.path ?? ""}`.trim() : source, remote, path: p.path, commit: p.commit ?? p.installation?.currentRevision ?? null, fromGitHub };
}

function latestTag() {
  for (let i = 0; i < 3; i++) {
    const out = run("git", ["ls-remote", "--tags", `https://github.com/${REPO}.git`], { quiet: true });
    if (out) {
      const tags = [...out.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
      tags.sort((a, b) => { const x = a.slice(1).split(".").map(Number), y = b.slice(1).split(".").map(Number); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; });
      if (tags.length) return { tag: tags.at(-1), online: true };
    }
  }
  return { tag: DEFAULT_REF, online: false };
}

const dataFile = join(home, "plugin-settings", PLUGIN_ID, "index.json");
function backup(reason) {
  if (!existsSync(dataFile)) { say("· 没有已保存的数据，无需备份"); return null; }
  const dir = join(home, "work-indexs-backups");
  mkdirSync(dir, { recursive: true });
  const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const to = join(dir, `index-${ts}-${reason}.json`);
  copyFileSync(dataFile, to);
  say(`· 已备份数据：${to}`);
  return to;
}
function restore(from) {
  if (!from) return;
  mkdirSync(join(home, "plugin-settings", PLUGIN_ID), { recursive: true });
  copyFileSync(from, dataFile);
  run("paseo", ["plugin", "reload", PLUGIN_ID, ...homeArgs]);
  say("· 已恢复数据并重新加载插件");
}
function verifyRunning() {
  for (let i = 0; i < 10; i++) {
    const p = installed();
    if (p?.status === "running") return p;
    sleep(1);
  }
  const logs = run("paseo", ["plugin", "logs", PLUGIN_ID, ...homeArgs], { quiet: true }) ?? "";
  fail(`插件没有进入运行状态。最近日志：\n${logs.split("\n").slice(-8).join("\n")}`);
}
const ref = () => { const r = opt("ref"); if (r && !/^v\d+\.\d+\.\d+$/.test(r)) fail(`版本格式应为 vX.Y.Z：${r}`); return r ?? null; };
const nextSteps = () => {
  say("下一步：");
  say("  1. 让使用这台 Daemon 的人重新加载 Kinyo Buddy / Paseo App。");
  say("  2. 左侧栏打开「工作索引」，按提示新建这台电脑的空间或沿用已有空间。");
  say("  3. 在空间设置里填自己的目录前缀；工作区右侧 Explorer 点「+」添加「工作索引」或「我的关注」。");
};
const confirmGate = (what) => {
  if (yes) return;
  say(`（演练）将要：${what}`);
  say("这会影响所有连接这台 Daemon 的人。确认后加 --yes 再运行一次。");
  process.exit(0);
};

const v = paseoVersion();
switch (cmd) {
  case "status": {
    const p = installed();
    const latest = latestTag();
    say(`Paseo 版本：${v.text}${v.ok ? "" : "（低于 0.15.0，无法安装）"}`);
    say(`最新发布：${latest.tag}${latest.online ? "" : "（暂时连不上 GitHub，显示的是内置默认版本）"}`);
    if (!p) say("工作索引：未安装");
    else {
      say(`工作索引：${p.status}，来源 ${p.source}${p.remote ? `（${p.remote}）` : ""}，提交 ${p.commit ? p.commit.slice(0, 7) : "-"}`);
      if (!p.fromGitHub) say("提示：不是从 GitHub 安装的，update 不可用；如需改为 GitHub 来源，用 switch。");
    }
    say(`数据：${existsSync(dataFile) ? `${dataFile}（${statSync(dataFile).size} 字节）` : "尚无"}`);
    break;
  }
  case "install": {
    if (!v.ok) fail(`Paseo ${v.text} 太旧，需要 0.15.0 或更高。`);
    const p = installed();
    if (p) fail(`已经安装（${p.status}，来源 ${p.source}）。升级请用 update，改为 GitHub 来源请用 switch。`);
    const target = ref() ?? latestTag().tag;
    confirmGate(`从 ${SOURCE} 安装 ${target}`);
    run("paseo", ["plugin", "install", SOURCE, "--ref", target, ...homeArgs], { unchanged: true });
    const now = verifyRunning();
    say(`✓ 已安装 ${target}（提交 ${now.commit?.slice(0, 7) ?? "-"}），状态 running`);
    nextSteps();
    break;
  }
  case "update": {
    const p = installed();
    if (!p) fail("还没有安装。请用 install。");
    if (!p.fromGitHub) fail(`当前来源是 ${p.source}${p.remote ? `（${p.remote}）` : ""}，不是 GitHub，无法用 update。需要改为 GitHub 来源时用 switch（会先备份并恢复数据）。`);
    const target = ref() ?? latestTag().tag;
    confirmGate(`把工作索引更新到 ${target}`);
    backup(`pre-${target}`);
    run("paseo", ["plugin", "update", PLUGIN_ID, "--ref", target, ...homeArgs], { unchanged: true });
    const now = verifyRunning();
    say(`✓ 已更新到 ${target}（提交 ${now.commit?.slice(0, 7) ?? "-"}），数据保留`);
    say("让使用这台 Daemon 的人重新加载 App 即可看到新版本。");
    break;
  }
  case "switch": {
    if (!v.ok) fail(`Paseo ${v.text} 太旧，需要 0.15.0 或更高。`);
    const p = installed();
    if (!p) fail("还没有安装。请用 install。");
    if (p.fromGitHub) fail("已经是 GitHub 来源，用 update 即可。");
    const target = ref() ?? latestTag().tag;
    confirmGate(`备份数据 → 移除当前安装（来源 ${p.source}）→ 从 ${SOURCE} 安装 ${target} → 恢复数据`);
    const saved = backup("pre-switch");
    // Check GitHub is reachable before removing anything, so a network failure leaves the old install intact.
    if (!run("git", ["ls-remote", `https://github.com/${REPO}.git`, `refs/tags/${target}`], { quiet: true })) fail(`连不上 GitHub 或找不到 ${target}，没有做任何改动。稍后再试。`);
    run("paseo", ["plugin", "remove", PLUGIN_ID, ...homeArgs]);
    const out = run("paseo", ["plugin", "install", SOURCE, "--ref", target, ...homeArgs], { quiet: true });
    if (out === null) fail(`已移除旧安装，但从 GitHub 安装失败。数据备份在 ${saved ?? "（无数据）"}。稍后运行 install --yes，再把备份复制回 ${dataFile} 并运行 paseo plugin reload ${PLUGIN_ID}。`);
    verifyRunning();
    restore(saved);
    const now = verifyRunning();
    say(`✓ 已改为从 GitHub 安装 ${target}（提交 ${now.commit?.slice(0, 7) ?? "-"}），数据已恢复`);
    break;
  }
  case "uninstall": {
    const p = installed();
    if (!p) { say("没有安装，无需卸载。"); break; }
    confirmGate("备份数据后移除工作索引插件（移除会删除插件设置，备份会保留）");
    const saved = backup("pre-uninstall");
    run("paseo", ["plugin", "remove", PLUGIN_ID, ...homeArgs]);
    say("✓ 已移除工作索引插件");
    if (saved) say(`数据备份在 ${saved}。重新安装后，可把它复制回 ${dataFile} 并运行 paseo plugin reload ${PLUGIN_ID} 恢复。`);
    break;
  }
  case "backup": {
    backup("manual") ?? say("没有可备份的数据。");
    break;
  }
  default:
    fail(`未知命令：${cmd}。可用：status、install、update、switch、uninstall、backup`);
}
