# TraceForce agent setup

A Claude Code plugin that sets up an employee's laptop with popular AI coding agents, MCP servers and
skills, so you can see them show up in TraceForce. Works on macOS and Windows. On a Mac, use an
administrator account (it adds Cursor to Applications).

## What it sets up

| Part | Items |
|---|---|
| Agents | Codex and Cursor. Install Claude Code yourself first (below). |
| MCP servers | Claude Code: GitHub, Context7. Codex: Atlassian (Jira, Confluence), Miro. Cursor: Figma, Canva. |
| Claude Code skills | pdf, docx, xlsx, pptx, skill-creator from [anthropics/skills](https://github.com/anthropics/skills) |

Anything already on the laptop is left as is, and re-running is safe. It only writes your own
user settings, never company-managed ones. You never type passwords or tokens into it: every
sign-in happens in your browser.

## Install and run

1. Install Claude Code: https://code.claude.com/docs/en/setup
2. In Claude Code, run:

   ```
   /plugin marketplace add traceforce/traceforce-agent-setup
   /plugin install ai-agents-setup@traceforce-agent-setup
   ```

3. Ask Claude: "Set up this laptop with the TraceForce agent setup."
4. At the end, Claude gives you a short sign-in checklist. Do those sign-ins, then use each agent
   once.

## Where everything goes

The summary at the end of the run lists exactly what was installed or added (`INSTALLED`,
`ADDED`) and what was already there (`SKIPPED`). Keep it if you may want to remove things later.

To undo, ask Claude: "Undo the TraceForce agent setup." It removes only what the setup added, as
saved in `installed.json` (below), and leaves everything that was already on the laptop.
`~` is your home folder (on Windows, `%USERPROFILE%`).

| What | Where |
|---|---|
| Codex | macOS: `~/.codex/packages/standalone`, linked as `~/.local/bin/codex`; its installer may add a `# >>> Codex installer >>>` PATH block to `~/.zprofile`. Windows: `%LOCALAPPDATA%\Programs\OpenAI\Codex`, added to your PATH. |
| Cursor | macOS: `/Applications/Grok Build.app`. Windows: winget package `Anysphere.Cursor` (for your user only). |
| GitHub MCP server program | macOS: `~/.local/bin/github-mcp-server`. Windows: winget package `GitHub.github-mcp-server`. |
| Claude Code MCP servers (`github`, `context7`) | `~/.claude.json`, under `mcpServers` |
| Codex MCP servers (`atlassian`, `miro`) | `~/.codex/config.toml`, as `[mcp_servers.atlassian]` and `[mcp_servers.miro]` |
| Cursor MCP servers (`figma`, `canva`) | `~/.cursor/mcp.json`, under `mcpServers` |
| Claude Code skills | `~/.claude/skills/<name>`, one folder each |
| Node.js, only if version 18 or later was missing | macOS: `~/.traceforce-agent-setup/node`. Windows: `%LOCALAPPDATA%\traceforce-agent-setup\node`. Not added to your PATH. |
| List of what the setup added (used to undo) | macOS: `~/.traceforce-agent-setup/installed.json`. Windows: `%LOCALAPPDATA%\traceforce-agent-setup\installed.json`. |
| This plugin | Claude Code: run `/plugin` to manage it |

If Codex or Cursor is not installed, their MCP servers go to Claude Code instead. Before changing
`config.toml` or `mcp.json`, the setup saves a copy next to it named `*.bak-<date and time>`.
