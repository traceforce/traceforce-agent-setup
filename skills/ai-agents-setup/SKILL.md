---
name: ai-agents-setup
description: Set up a macOS or Windows computer with AI coding agents. Installs Codex CLI and Cursor, adds the GitHub, Context7, Atlassian, Miro, Figma and Canva MCP servers (each to one of Claude Code, Codex or Cursor), installs starter Claude Code skills (pdf, docx, xlsx, pptx, skill-creator), and ends with sign-in steps. Use this whenever the user asks to set up, install or bootstrap AI agents, MCP servers or Claude Code skills on their computer, asks what is installed or how to sign in, or asks to undo or revert this setup, even if they do not name this skill.
---

# AI agents setup (macOS and Windows)

Installs a standard set of AI coding agents, MCP servers and Claude Code skills. `manifest.json`
says what to install; `scripts/setup.mjs` does it on both systems. Re-running is safe: anything
already installed or configured is skipped.

`<skill>` below is this skill's folder; `<node>` is the Node.js path from step 3. Always quote both.
On Windows your shell may be Git Bash or PowerShell: in PowerShell, start each `"<node>" ...` command
with `& ` (for example `& "<node>" "<skill>/scripts/setup.mjs" status`).

## What gets installed

| Part | Items |
|---|---|
| Agents | Codex CLI, Cursor (on a Mac now called Grok Build). Claude Code is checked, not installed. |
| MCP servers, each added to one agent | Claude Code: GitHub, Context7. Codex: Atlassian (Jira, Confluence), Miro. Cursor: Figma, Canva. If Codex or Cursor is not installed, its servers go to Claude Code. |
| Claude Code skills | pdf, docx, xlsx, pptx, skill-creator from `anthropics/skills` |

On a Mac, Cursor goes into Applications, which needs an
administrator account. Codex comes from OpenAI's own installer; Windows uses winget for Cursor and the GitHub MCP server.

## Workflow

1. **Check the OS.** Use the platform from your environment info: `darwin` is macOS, `win32` is
   Windows. Other systems are not supported: say so and stop.

2. **Confirm the plan.** Show the table above and ask whether to install everything or skip some.
   Turn the answer into `--skip` ids: agents `codex, cursor`; MCPs `github, atlassian,
   figma, miro, canva, context7`; skills by name. Tell the user that they will sign in to each tool themselves at the end.

3. **Get Node.js.** The bootstrap uses the Node.js 18+ already on PATH, or downloads the official
   build into a private folder (`~/.traceforce-agent-setup/node`, on Windows
   `%LOCALAPPDATA%\traceforce-agent-setup\node`) without changing PATH.
   - macOS: `bash "<skill>/scripts/bootstrap-mac.sh"`.
   - Windows (works from Git Bash and PowerShell): `powershell.exe -NoProfile -ExecutionPolicy Bypass -File "<skill>/scripts/bootstrap-windows.ps1"`.
   - Exit code 1 (in PowerShell, `$LASTEXITCODE`) means the download failed: show the message, ask
     the user to check the network, and run it again.
   - The last line printed is `NODE=<path>`; use that full path as `<node>`, because a downloaded
     Node is not on PATH. In Git Bash, write `C:\Users\me\AppData\...\node.exe` as
     `/c/Users/me/AppData/.../node.exe`.

4. **Install:** `"<node>" "<skill>/scripts/setup.mjs" all`, adding `--skip "a,b"` if needed, with a
   command timeout of 600000 ms. If it times out, run it again; finished items are skipped. To go step by step, run
   `agents`, `mcps` and `skills` separately; with a single step `--only a,b` also works.
   - MCP servers go into user-level config only: `~/.claude.json` (via `claude mcp add`),
     `~/.codex/config.toml` and `~/.cursor/mcp.json`. A server already set up in any
     of them, under any name, is left alone, and files are backed up before they change.

5. **Hand over.** Run `"<node>" "<skill>/scripts/setup.mjs" login` with the same `--skip` and give the user:
   - a short table of what was installed, skipped and failed (from the script's Summary), and
   - the sign-in steps as a numbered checklist. Every sign-in happens in the browser. On Windows the
     first step is to quit every agent app and code editor (such as VS Code), including Claude Code,
     close every terminal window, and open them again: programs installed just now are only found by
     apps started after the install. Tell the user to copy the checklist first, or to run
     `claude --continue` in the same folder afterwards to see it again.

Every command accepts `--dry-run` to print what would happen. `status` shows the current state.

## Undo

When the user asks to undo or revert the setup, remove only what the setup added. Every run saves
those items (`INSTALLED` or `ADDED`; `name` is an MCP server's config key) to
`~/.traceforce-agent-setup/installed.json` (on Windows `%LOCALAPPDATA%\traceforce-agent-setup\installed.json`).
Never remove anything else: items the setup found already there were never saved. If the file is
missing, say so and stop; do not guess by name. List what you will remove and ask the user to
confirm first.

| Item | How to remove it (nothing else) |
|---|---|
| MCP server added to Claude Code | `claude mcp remove -s user <name>` |
| MCP server added to Codex | delete only its `[mcp_servers.<name>]` table from `~/.codex/config.toml` |
| MCP server added to Cursor | delete only its key under `mcpServers` in `~/.cursor/mcp.json` |
| Skill | delete the folder `~/.claude/skills/<name>` |
| GitHub MCP server program | macOS: delete `~/.local/bin/github-mcp-server`. Windows: `winget uninstall --id GitHub.github-mcp-server --exact` |
| Codex CLI | macOS: delete `~/.codex/packages/standalone`, the links `~/.local/bin/codex` and `~/.local/bin/codex-code-mode-host` if they point into it, and the `# >>> Codex installer >>>` block in `~/.zprofile`. Windows: delete `%LOCALAPPDATA%\Programs\OpenAI\Codex` and remove that folder's `bin` from the user PATH. Never delete the rest of `~/.codex` (settings, sign-in, history). |
| Cursor | macOS: move `/Applications/Grok Build.app` (or `Cursor.app`) to the Trash. Windows: `winget uninstall --id Anysphere.Cursor --exact` |

If an item is already gone, or no longer matches what the setup added, leave it and say so.
Finally delete `~/.traceforce-agent-setup` (on Windows `%LOCALAPPDATA%\traceforce-agent-setup`),
including `installed.json`: only this setup creates it. Leave the `*.bak-*` copies; tell the user where they are.

## Rules

- Write only user-level config. Never edit system-wide or admin-managed files (Claude Code
  `managed-settings.json`, `/etc/codex/*`, `%ProgramData%\OpenAI\Codex\*`, Cursor `hooks.json`);
  they may belong to the company's device management.
- Never ask for, type or store passwords, tokens or OAuth secrets. The user signs in in the browser.
- Do not uninstall, upgrade or downgrade anything the user already has.
- If something fails, report the script's exact error, carry on with the rest, and check
  `references/troubleshooting.md`.
