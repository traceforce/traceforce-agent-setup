#!/usr/bin/env node
// Installs Codex, Cursor, MCP servers (GitHub, Atlassian, Figma, Miro, Canva, Context7) and Claude Code skills.
// Runs on macOS and Windows (winget for Cursor and the GitHub MCP server). Needs Node 18+.
//
// Usage: node setup.mjs <command> [--only a,b] [--skip a,b] [--dry-run]
//   status       show what is installed and configured (changes nothing)
//   agents       install Codex and Cursor
//   mcps         add the MCP servers to Claude Code, Codex and Cursor (user-level config only)
//   skills       install the Claude Code skills from GitHub
//   all          agents, then mcps, then skills, then status
//   login        print the sign-in steps
//
// --only / --skip take agent ids for `agents`, MCP names for `mcps`, skill names for `skills`.
// With `all`, prefer --skip (ids are matched in every step, so --only would empty the other steps).

import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = JSON.parse(fs.readFileSync(path.join(HERE, "..", "manifest.json"), "utf8"));
const IS_WIN = process.platform === "win32";
const IS_MAC = process.platform === "darwin";
const OS_KEY = IS_WIN ? "windows" : "mac";
const HOME = os.homedir();
const LOGIN_PATH = process.env.PATH;

// ---------- argument parsing ----------
const argv = process.argv.slice(2);
const VALUE_FLAGS = new Set(["--only", "--skip"]);
const command = argv.find((a, i) => !a.startsWith("--") && !VALUE_FLAGS.has(argv[i - 1])) || "status";
const flag = (name) => argv.includes(`--${name}`);
const listFlag = (name) => {
  const i = argv.indexOf(`--${name}`);
  if (i === -1 || !argv[i + 1]) return null;
  return argv[i + 1].split(",").map((s) => s.trim()).filter(Boolean);
};
const DRY = flag("dry-run");
const ONLY = listFlag("only");
const SKIP = listFlag("skip") || [];
const selected = (id) => (!ONLY || ONLY.includes(id)) && !SKIP.includes(id);

// ---------- output helpers ----------
const results = [];
const log = (msg = "") => console.log(msg);
const step = (msg) => log(`\n==> ${msg}`);
// name: the config key, for MCP servers.
const record = (area, item, outcome, detail = "", name) => {
  results.push({ area, item, outcome, detail, ...(name && { name }) });
  log(`    [${outcome}] ${item}${detail ? ` - ${detail}` : ""}`);
};

// ---------- process helpers ----------
function quoteWin(arg) {
  if (arg === "") return '""';
  return /[\s"&|<>^()]/.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg;
}

// Runs a command with inherited stdio. Returns the exit code (0 in dry-run).
function run(cmd, args = [], env = {}) {
  log(`    $ ${[cmd, ...args].map((a) => (IS_WIN ? quoteWin(a) : /\s/.test(a) ? `'${a}'` : a)).join(" ")}`);
  if (DRY) return 0;
  const opts = { stdio: "inherit", env: { ...process.env, ...env } };
  // Windows needs a shell to run .cmd shims such as claude.cmd.
  const r = IS_WIN
    ? spawnSync([cmd, ...args].map(quoteWin).join(" "), { ...opts, shell: true })
    : spawnSync(cmd, args, opts);
  if (r.error) {
    log(`    ! ${r.error.message}`);
    return 127;
  }
  return r.status ?? 1;
}

// Runs a command and captures stdout. Never prints; also runs in dry-run (read-only use only).
function capture(cmd, args = []) {
  const opts = { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] };
  const r = IS_WIN
    ? spawnSync([cmd, ...args].map(quoteWin).join(" "), { ...opts, shell: true })
    : spawnSync(cmd, args, opts);
  return { code: r.error ? 127 : r.status ?? 1, out: (r.stdout || "") + (r.stderr || "") };
}

function which(cmd) {
  const r = capture(IS_WIN ? "where" : "which", [cmd]);
  return r.code === 0 ? r.out.split(/\r?\n/)[0].trim() : null;
}

function expand(p) {
  let s = p.replace(/^~(?=$|[\\/])/, HOME);
  s = s.replace(/%([^%]+)%/g, (_, v) => process.env[v] ?? `%${v}%`);
  return path.normalize(s);
}

// Installers change PATH in the registry, not in this process. Add those entries, keeping
// session-only ones (claude may be on no registry PATH).
function refreshWindowsPath() {
  if (!IS_WIN) return;
  const r = capture("powershell", [
    "-NoProfile",
    "-Command",
    "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')",
  ]);
  if (r.code === 0 && r.out.trim()) {
    const seen = new Set();
    const dirs = [path.dirname(process.execPath), ...r.out.trim().split(";"), ...(process.env.Path || "").split(";"), path.join(HOME, ".local", "bin")];
    process.env.Path = dirs.filter((d) => d && !seen.has(d.toLowerCase()) && seen.add(d.toLowerCase())).join(";");
    process.env.PATH = process.env.Path;
  }
}

function wingetHas(id) {
  const r = capture("winget", ["list", "--id", id, "--exact", "--accept-source-agreements", "--disable-interactivity"]);
  return r.code === 0 && r.out.toLowerCase().includes(id.toLowerCase());
}

function wingetInstall(id, extra = []) {
  const code = run("winget", [
    "install", "--id", id, "--exact", "--silent",
    "--accept-package-agreements", "--accept-source-agreements", "--disable-interactivity", ...extra,
  ]);
  refreshWindowsPath();
  return code;
}

// ---------- agents ----------
function isInstalled(agent) {
  const spec = agent[OS_KEY] || {};
  if (spec.cli && which(spec.cli)) return true;
  for (const app of spec.apps || []) {
    if (fs.existsSync(path.join("/Applications", app)) || fs.existsSync(path.join(HOME, "Applications", app))) return true;
  }
  for (const p of spec.paths || []) if (fs.existsSync(expand(p))) return true;
  if (IS_WIN && spec.winget && wingetHas(spec.winget)) return true;
  return false;
}

function cmdAgents() {
  step(`Installing agents (${OS_KEY})`);
  for (const agent of MANIFEST.agents) {
    if (!selected(agent.id)) continue;
    log(`\n  ${agent.name}`);
    const installed = isInstalled(agent);
    if (agent.preinstalled) {
      record("agents", agent.name, installed ? "OK" : "MISSING", installed ? "already installed" : "install it first");
      continue;
    }
    if (installed) {
      record("agents", agent.name, "SKIPPED", "already installed");
      continue;
    }
    const spec = agent[OS_KEY];
    let code;
    if (spec.script) {
      // The installer adds codex to the shell profile only if it is not already on the user's own PATH.
      code = IS_MAC ? run("/bin/sh", ["-c", spec.script], { PATH: LOGIN_PATH }) : run("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", spec.script]);
      refreshWindowsPath();
    } else if (spec.winget) {
      if (!which("winget")) {
        record("agents", agent.name, "FAILED", `winget is needed to install ${agent.name}; install it, then re-run`);
        continue;
      }
      code = wingetInstall(spec.winget, spec.wingetArgs);
    } else {
      try {
        fs.accessSync("/Applications", fs.constants.W_OK);
      } catch {
        record("agents", agent.name, "FAILED", `adding ${agent.name} to Applications needs an administrator account on this Mac; sign in as an administrator or ask IT, then re-run`);
        continue;
      }
      code = installCursorMac(spec);
    }
    // A piped installer can exit 0 after a failed download, so check the result.
    const ok = code === 0 && (DRY || isInstalled(agent));
    record("agents", agent.name, !ok ? "FAILED" : DRY ? "WOULD INSTALL" : "INSTALLED", ok ? "" : code ? `installer exit code ${code}` : "it was not found after the install; check the network and re-run");
  }
}

// Same zip Homebrew's cask uses. Checked for Apple's signature and the vendor's team id, then
// copied next to /Applications and moved in, so a failed run leaves nothing half-copied.
function installCursorMac(spec) {
  const arch = process.arch === "arm64" ? "arm64" : "x64";
  const sh = [
    "set -e",
    `t=$(mktemp -d); d=$(mktemp -d /Applications/.ai-agents-setup.XXXXXX); trap 'rm -rf "$t" "$d"' EXIT`,
    `sha=$(curl -fsSL "$1" | sed -n 's/.*"commitSha":"\\([0-9a-f]*\\)".*/\\1/p')`,
    `[ -n "$sha" ]`,
    `curl -fsSL -o "$t/app.zip" "https://downloads.cursor.com/production/$sha/darwin/$2/Cursor-darwin-$2.zip"`,
    `ditto -x -k "$t/app.zip" "$t/x"`,
    `for app in "$t"/x/*.app; do break; done`,
    `codesign --verify --deep --strict "$app"`,
    `codesign -dv "$app" 2>&1 | grep -qx "TeamIdentifier=$3"`,
    `n=$(basename "$app"); [ ! -e "/Applications/$n" ]`,
    `ditto "$app" "$d/$n"; mv "$d/$n" "/Applications/$n"`,
  ].join("\n");
  return run("/bin/sh", ["-c", sh, "sh", spec.download.replace("{arch}", arch), arch, spec.team]);
}

// ---------- MCPs ----------
// The official release binary has GitHub's OAuth app built in, so it needs no token.
// Returns the command to configure or throws.
let githubCmd;
function githubCommand() {
  if (githubCmd instanceof Error) throw githubCmd;
  if (githubCmd) return githubCmd;
  const fail = (msg) => {
    throw (githubCmd = new Error(msg));
  };
  const gh = MANIFEST.githubServer;
  if (IS_MAC) {
    // A full path works from Dock-launched apps, and Scout matches it by its file name.
    const bin = expand(gh.macPath);
    // A file left by an interrupted download does not run; replace it.
    const works = () => capture(bin, ["--version"]).code === 0;
    if (!works()) {
      log(`\n  Installing the GitHub MCP server to ${bin}`);
      const url = gh.macUrl.replace("{arch}", process.arch === "arm64" ? "arm64" : "x86_64");
      // Extract next to the target and move it in only once it runs, so a failed download changes nothing.
      const sh = 'set -e; mkdir -p "$2"; t=$(mktemp -d "$2/.github-mcp-server.XXXXXX"); trap \'rm -rf "$t"\' EXIT; ' +
        'curl -fsSL "$1" | tar -xzf - -C "$t" github-mcp-server; chmod +x "$t/github-mcp-server"; ' +
        '"$t/github-mcp-server" --version >/dev/null; mv -f "$t/github-mcp-server" "$2/github-mcp-server"';
      const code = run("/bin/sh", ["-c", sh, "sh", url, path.dirname(bin)]);
      if (code !== 0 || (!DRY && !works())) fail("could not download the GitHub MCP server; check the network and re-run");
      record("mcps", "GitHub MCP server program", DRY ? "WOULD INSTALL" : "INSTALLED", bin);
    }
    return (githubCmd = bin);
  }
  // Windows: a full path ending in .exe would not match Scout's catalog, so rely on PATH.
  if (!which("github-mcp-server")) {
    if (!which("winget")) fail("winget is needed to install the GitHub MCP server; install it, then re-run");
    log("\n  Installing the GitHub MCP server");
    if (wingetInstall(gh.winget) !== 0 || (!DRY && !which("github-mcp-server"))) fail("the GitHub MCP server could not be installed");
    record("mcps", "GitHub MCP server program", DRY ? "WOULD INSTALL" : "INSTALLED", gh.winget);
  }
  return (githubCmd = "github-mcp-server");
}

// What to write for an MCP: { url } or { command, args }. Throws if its program could not be installed.
function entryFor(mcp) {
  if (mcp.url) return { url: mcp.url };
  return { command: mcp.name === "github" ? githubCommand() : mcp.command, args: mcp.args };
}

// Same rules as Scout's matcher: exact token, exact file name, or the pattern followed by @ : / \ . [ < > == ~= !=
const BOUNDARY = /^([@:/\\.[<>]|[=~!]=)/;
function tokenMatches(token, patterns) {
  const t = String(token).trim().replace(/^["']|["']$/g, "").toLowerCase();
  const base = t.split(/[\\/]/).filter(Boolean).pop() || "";
  return patterns.map((p) => p.toLowerCase()).some((p) => t === p || base === p || (t.startsWith(p) && BOUNDARY.test(t.slice(p.length))));
}

// Same rules as Scout's analyzeURL: exact host (or ".suffix" host), then the path contains a pattern path.
function urlMatches(url, urlPatterns = []) {
  try {
    const u = new URL(String(url).trim().toLowerCase());
    if (!/^https?:$/.test(u.protocol)) return false;
    const hostOk = (h) => (h.startsWith(".") ? u.hostname.endsWith(h) : u.hostname === h);
    return urlPatterns.some((p) => hostOk(p.host) && (!p.paths?.length || p.paths.some((x) => u.pathname.includes(x))));
  } catch {
    return false;
  }
}

// URL tokens count too: Scout recognizes hosted servers reached through a bridge such as `npx mcp-remote <url>`.
// Like Scout's tokenizeCommandArgs + norm: a joined string such as "npx -y mcp-remote <url>" is several tokens.
const splitTokens = (tokens) => tokens.flatMap((t) => String(t).split(/\s+/)).map((t) => t.replace(/^["']+|["']+$/g, "")).filter(Boolean);
const entryMatches = (mcp, e) => {
  const tokens = splitTokens(e.tokens);
  return tokens.some((t) => tokenMatches(t, mcp.patterns || [])) || [e.url, ...tokens].some((t) => t && urlMatches(t, mcp.urlPatterns));
};

function readJson(file) {
  if (!fs.existsSync(file)) return {};
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function backup(file) {
  if (!fs.existsSync(file) || DRY) return;
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  fs.copyFileSync(file, `${file}.bak-${stamp}`);
}

const claudeConfigFile = () => path.join(HOME, ".claude.json");
const cursorConfigFile = () => path.join(HOME, ".cursor", "mcp.json");
const codexConfigFile = () => path.join(process.env.CODEX_HOME || path.join(HOME, ".codex"), "config.toml");
const tomlString = (s) => JSON.stringify(s); // JSON string escaping is valid TOML basic-string escaping

function jsonServers(file) {
  const servers = readJson(file).mcpServers || {};
  return Object.fromEntries(
    Object.entries(servers).map(([name, e]) => [name, { tokens: [e?.command, ...(Array.isArray(e?.args) ? e.args : [])].filter(Boolean), url: e?.url || "", token: Boolean(e?.env?.GITHUB_PERSONAL_ACCESS_TOKEN) }]),
  );
}

// shortcut: reads [mcp_servers.<name>] tables only and treats every string in one as a token;
// servers written as inline tables are not seen (Codex itself writes tables).
function codexServers() {
  const file = codexConfigFile();
  if (!fs.existsSync(file)) return {};
  const servers = {};
  let cur = null;
  let sub = false;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (/^\s*#/.test(line)) continue;
    const header = line.match(/^\s*\[\s*([^\]]+?)\s*\]\s*(#.*)?$/);
    if (header) {
      // Subtables such as [mcp_servers.<name>.env] are read only for the GitHub token.
      const m = header[1].match(/^mcp_servers\.(?:"([^"]+)"|'([^']+)'|([A-Za-z0-9_-]+))(\..+)?$/);
      cur = m ? (servers[m[1] ?? m[2] ?? m[3]] ??= { tokens: [], url: "", token: false }) : null;
      sub = Boolean(m?.[4]);
      continue;
    }
    if (!cur) continue;
    if (line.includes("GITHUB_PERSONAL_ACCESS_TOKEN")) cur.token = true;
    if (sub) continue;
    const strings = [...line.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((m) => m[1] ?? m[2]);
    if (/^\s*url\s*=/.test(line) && strings[0]) cur.url = strings[0];
    else cur.tokens.push(...strings);
  }
  return servers;
}

const TARGETS = {
  "claude-code": { file: claudeConfigFile, read: () => jsonServers(claudeConfigFile()), write: writeClaude },
  codex: { file: codexConfigFile, read: codexServers, write: writeCodex },
  cursor: { file: cursorConfigFile, read: () => jsonServers(cursorConfigFile()), write: writeCursor },
};
const agentName = (id) => MANIFEST.agents.find((a) => a.id === id).name;

// Each agent's configured servers; an Error in place of the map if its file cannot be read.
function readAll() {
  return Object.fromEntries(Object.entries(TARGETS).map(([id, t]) => {
    try {
      return [id, t.read()];
    } catch {
      return [id, new Error(`${t.file()} is not valid JSON; fix it and re-run`)];
    }
  }));
}

// [agent id, server name] of the first config entry that matches the MCP, if any.
function findMcp(mcp, all) {
  for (const [id, servers] of Object.entries(all)) {
    const name = servers instanceof Error ? null : Object.keys(servers).find((n) => entryMatches(mcp, servers[n]));
    if (name) return [id, name];
  }
  return null;
}

function writeClaude(todo, agentName) {
  for (const { mcp, entry, note } of todo) {
    const args = entry.url
      ? ["mcp", "add", "-s", "user", "--transport", "http", mcp.name, entry.url]
      : ["mcp", "add", "-s", "user", mcp.name, "--", entry.command, ...entry.args];
    const ok = run("claude", args) === 0;
    record("mcps", `${mcp.label} -> ${agentName}`, !ok ? "FAILED" : DRY ? "WOULD ADD" : "ADDED", note, mcp.name);
  }
}

// `codex mcp add` starts the OAuth sign-in at once and waits on the browser; append tables instead.
function writeCodex(todo, agentName) {
  let block = "";
  for (const { mcp, entry } of todo) {
    block += `\n[mcp_servers.${mcp.name.includes("-") ? tomlString(mcp.name) : mcp.name}]\n`;
    block += entry.url ? `url = ${tomlString(entry.url)}\n` : `command = ${tomlString(entry.command)}\nargs = [${entry.args.map(tomlString).join(", ")}]\n`;
  }
  if (!DRY) {
    const file = codexConfigFile();
    backup(file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const existing = fs.existsSync(file) ? fs.readFileSync(file, "utf8") : "";
    fs.writeFileSync(file, existing + (existing && !existing.endsWith("\n") ? "\n" : "") + block);
    log(`    wrote ${file}`);
  }
  for (const { mcp, note } of todo) record("mcps", `${mcp.label} -> ${agentName}`, DRY ? "WOULD ADD" : "ADDED", note, mcp.name);
}

// Cursor has no CLI for MCPs: merge into ~/.cursor/mcp.json, keeping every existing entry.
function writeCursor(todo, agentName) {
  const file = cursorConfigFile();
  const config = readJson(file);
  config.mcpServers ||= {};
  for (const { mcp, entry } of todo) config.mcpServers[mcp.name] = entry;
  if (!DRY) {
    backup(file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(config, null, 2) + "\n");
    log(`    wrote ${file}`);
  }
  for (const { mcp, note } of todo) record("mcps", `${mcp.label} -> ${agentName}`, DRY ? "WOULD ADD" : "ADDED", note, mcp.name);
}

function cmdMcps() {
  step("Adding MCP servers (each to one agent, user-level config)");
  const all = readAll();
  const todo = {};
  for (const mcp of MANIFEST.mcps.filter((m) => selected(m.name))) {
    const found = findMcp(mcp, all);
    if (found) {
      record("mcps", mcp.label, "SKIPPED", `already configured in ${agentName(found[0])} as ${found[1]}`);
      continue;
    }
    let id = mcp.agent;
    let note = "";
    if (id !== "claude-code" && !isInstalled(MANIFEST.agents.find((a) => a.id === id))) {
      note = `${agentName(id)} is not installed, so it was added to Claude Code instead`;
      id = "claude-code";
    }
    const item = `${mcp.label} -> ${agentName(id)}`;
    if (all[id] instanceof Error) record("mcps", item, "FAILED", all[id].message);
    else if (all[id][mcp.name]) record("mcps", item, "SKIPPED", `the name ${mcp.name} is already used by a different server; left untouched`);
    else {
      try {
        (todo[id] ||= []).push({ mcp, entry: entryFor(mcp), note });
      } catch (e) {
        record("mcps", item, "FAILED", e.message);
      }
    }
  }
  for (const [id, items] of Object.entries(todo)) {
    log(`\n  ${agentName(id)}`);
    try {
      TARGETS[id].write(items, agentName(id));
    } catch (e) {
      for (const { mcp } of items) record("mcps", `${mcp.label} -> ${agentName(id)}`, "FAILED", e.message);
    }
  }
}

// ---------- skills ----------
// A pinned commit, so every laptop gets folders Scout's catalog knows.
function cmdSkills() {
  const { repo, commit, names } = MANIFEST.skills;
  step(`Installing Claude Code skills from ${repo}`);
  const skillsDir = path.join(HOME, ".claude", "skills");
  const todo = [];
  for (const name of names.filter(selected)) {
    if (fs.existsSync(path.join(skillsDir, name))) record("skills", name, "SKIPPED", "already installed");
    else todo.push(name);
  }
  if (!todo.length) return;
  // Next to the skills folder, so each skill moves in whole and a failed run leaves nothing behind.
  const parent = path.dirname(skillsDir);
  if (!DRY) fs.mkdirSync(skillsDir, { recursive: true });
  const tmp = DRY ? path.join(parent, ".skills-download") : fs.mkdtempSync(path.join(parent, ".skills-download-"));
  try {
    const tgz = path.join(tmp, "skills.tar.gz");
    const top = `${repo.split("/")[1]}-${commit}`;
    let rc = run(IS_WIN ? "curl.exe" : "curl", ["-fsSL", "-o", tgz, `https://codeload.github.com/${repo}/tar.gz/${commit}`]);
    if (rc === 0) rc = run(IS_WIN ? "tar.exe" : "tar", ["-xzf", tgz, "-C", tmp, ...todo.map((n) => `${top}/skills/${n}`)]);
    for (const name of todo) {
      const src = path.join(tmp, top, "skills", name);
      const dst = path.join(skillsDir, name);
      if (DRY) record("skills", name, "WOULD INSTALL");
      else if (rc !== 0 || !fs.existsSync(src)) record("skills", name, "FAILED", "could not download the skills; check the network and re-run");
      else if (fs.existsSync(dst)) record("skills", name, "SKIPPED", "already installed");
      else {
        fs.renameSync(src, dst);
        record("skills", name, "INSTALLED");
      }
    }
  } finally {
    if (!DRY) fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---------- status ----------
function cmdStatus() {
  step(`Status (${OS_KEY})`);
  log("\n  Agents");
  for (const a of MANIFEST.agents) log(`    ${a.name.padEnd(30)} ${isInstalled(a) ? "installed" : "NOT installed"}`);
  log("\n  MCP servers (configured as)");
  const ids = Object.keys(TARGETS);
  const all = readAll();
  log(`    ${"".padEnd(30)} ${ids.map((id) => agentName(id).padEnd(16)).join("")}`);
  for (const m of MANIFEST.mcps) {
    const cells = ids.map((id) => (findMcp(m, { [id]: all[id] })?.[1] || "no").padEnd(16));
    log(`    ${m.label.padEnd(30)} ${cells.join("")}`);
  }
  log("\n  Claude Code skills");
  for (const name of MANIFEST.skills.names) {
    log(`    ${name.padEnd(30)} ${fs.existsSync(path.join(HOME, ".claude", "skills", name)) ? "installed" : "NOT installed"}`);
  }
}

// ---------- login ----------
function cmdLogin() {
  step("Sign-in steps (do these yourself)");
  const lines = [];
  // Where each MCP actually ended up, so fallbacks and existing entries print correctly.
  const all = readAll();
  const placed = MANIFEST.mcps.filter((m) => selected(m.name)).map((m) => [m, findMcp(m, all)]).filter(([, f]) => f);
  const entry = ([, f]) => all[f[0]][f[1]];
  // Only url entries get the agent's own sign-in; a bridge such as mcp-remote opens the browser itself.
  const signIn = placed.filter((p) => entry(p).url && p[0].oauth);
  const at = (id) => signIn.filter(([, f]) => f[0] === id);
  // Reopen first: on Windows, new commands (codex, github-mcp-server) are only on the PATH of programs started after the install.
  if (placed.length || IS_WIN) {
    lines.push(IS_WIN
      ? `Copy these steps somewhere first, because closing the terminal clears them. Then quit every agent app and code editor (such as VS Code), including Claude Code, Codex and Cursor, close every terminal window, and open them again so they find the newly installed programs${placed.length ? " and load the new MCP servers" : ""}. To see these steps again, run \`claude --continue\` in the same folder as before.`
      : "Quit and reopen Claude Code, Codex and Cursor so they load the new MCP servers.");
  }
  for (const a of MANIFEST.agents) if (a.login && selected(a.id) && isInstalled(a)) lines.push(`${a.name}: ${a.login}`);
  lines.push("In Chrome or Edge, sign in to Claude at https://claude.ai and to ChatGPT at https://chatgpt.com with your personal email.");
  const gh = placed.find(([m]) => m.name === "github");
  if (gh) {
    const where = agentName(gh[1][0]);
    const e = entry(gh);
    // The local server keeps its OAuth token in memory only; a token in env skips the browser.
    const perSession = !e.url && /^github-mcp-server(\.exe)?$/i.test(String(e.tokens[0]).split(/[\\/]/).pop()) && !e.token && !process.env.GITHUB_PERSONAL_ACCESS_TOKEN;
    if (perSession) lines.push(`GitHub: ask ${where} to list your GitHub repositories, then approve the sign-in in your browser. It asks again in each new ${where} session.`);
  }
  const labels = (list) => list.map(([m]) => m.label).join(", ");
  if (at("claude-code").length) lines.push(`Claude Code: type /mcp, pick each of ${labels(at("claude-code"))}, and choose Authenticate. Your browser opens to sign in.`);
  if (at("codex").length) lines.push(`Codex: in a terminal, run each command below and sign in when your browser opens:${at("codex").map(([, f]) => `\n         codex mcp login ${f[1]}`).join("")}`);
  if (at("cursor").length) lines.push(`Cursor: open Cursor Settings > Tools & MCP and click Connect next to each of ${labels(at("cursor"))}.`);
  lines.forEach((l, i) => log(`    ${i + 1}. ${l}`));
}

// ---------- main ----------
function summary() {
  if (!results.length) return;
  step("Summary");
  for (const r of results) log(`    ${r.outcome.padEnd(13)} ${r.area.padEnd(7)} ${r.item}${r.detail ? ` (${r.detail})` : ""}`);
  const failed = results.filter((r) => r.outcome === "FAILED" || r.outcome === "MISSING");
  log(failed.length ? `\n    ${failed.length} item(s) need attention.` : "\n    Nothing failed.");
  saveAdded();
}

// Keeps what this setup added (never what was already there) across runs, so undo works in any later session.
const STATE_DIR = IS_WIN ? path.join(process.env.LOCALAPPDATA || HOME, "traceforce-agent-setup") : path.join(HOME, ".traceforce-agent-setup");
const ADDED_FILE = path.join(STATE_DIR, "installed.json");
function saveAdded() {
  const added = results.filter((r) => r.outcome === "INSTALLED" || r.outcome === "ADDED");
  if (DRY || !added.length) return;
  try {
    const prev = fs.existsSync(ADDED_FILE) ? JSON.parse(fs.readFileSync(ADDED_FILE, "utf8")) : [];
    const at = new Date().toISOString();
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.writeFileSync(ADDED_FILE, JSON.stringify([...prev, ...added.map((r) => ({ ...r, at }))], null, 2) + "\n");
    log(`    Saved the list of what was added to ${ADDED_FILE} (used to undo).`);
  } catch (e) {
    log(`    Could not save the list of what was added to ${ADDED_FILE}: ${e.message}`);
  }
}

if (!IS_MAC && !IS_WIN) {
  console.error("This setup supports macOS and Windows only.");
  process.exit(2);
}
if (IS_WIN) refreshWindowsPath();
if (IS_MAC) {
  // Finds agents the user already installed (Homebrew, Codex's own installer) even when the shell PATH misses them.
  // ~/.local/bin even if missing: Codex's installer creates it.
  const extra = ["/opt/homebrew/bin", "/usr/local/bin", path.join(HOME, ".local", "bin")].filter(
    (d) => !(process.env.PATH || "").split(":").includes(d),
  );
  process.env.PATH = [...extra, process.env.PATH].join(":");
}
if (DRY) log("(dry run: nothing will be installed or written)");

const commands = {
  status: cmdStatus,
  agents: cmdAgents,
  mcps: cmdMcps,
  skills: cmdSkills,
  login: cmdLogin,
  all: () => [cmdAgents, cmdMcps, cmdSkills, cmdStatus].forEach(safe),
};
// One step's unexpected error must not stop the steps after it.
function safe(fn) {
  try {
    fn();
  } catch (e) {
    record("error", fn.name || command, "FAILED", e.message);
  }
}
if (!commands[command]) {
  console.error(`Unknown command "${command}". Use one of: ${Object.keys(commands).join(", ")}`);
  process.exit(2);
}
safe(commands[command]);
summary();
process.exit(results.some((r) => r.outcome === "FAILED") ? 1 : 0);
