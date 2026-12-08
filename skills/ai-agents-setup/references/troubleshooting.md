# Troubleshooting

## Installs

| Symptom | Cause and fix |
|---|---|
| Cursor "needs an administrator account" on a Mac | Only administrators can add apps to `/Applications`. Sign in as an administrator or ask IT to add Cursor, then re-run. |
| Cursor installed as "Grok Build" | Cursor was renamed Grok Build on macOS. The script treats either app as Cursor. |
| `codex` is "not found" on a Mac | Open a new terminal window: Codex's installer adds `~/.local/bin` to your PATH for new terminals only. |
| "winget is needed to install ..." | Install "App Installer" from the Microsoft Store (https://apps.microsoft.com/detail/9NBLGGH4NNS1), then re-run. |
| winget: "No package found matching input criteria" | Run `winget source update` and retry. |
| winget fails but the app looks installed | Some installers return an error after a successful install (for example when a restart is pending). Run `setup.mjs status` to check. |
| A newly installed command is "not found" on Windows | Only programs started after the install see it. Quit every agent app and code editor (such as VS Code), including Claude Code, close every terminal window, and open them again. |

## MCP servers

| Symptom | Cause and fix |
|---|---|
| A new server does not show up | Quit and reopen the agent. |
| GitHub server fails to start on Windows | `github-mcp-server` is not on PATH yet. Quit every agent app and code editor (such as VS Code), including Claude Code, close every terminal window, and open them again; if it still fails, run `winget install --id GitHub.github-mcp-server --exact`. |
| GitHub opens the browser in every new session | Expected: it does not save the sign-in, so every new session asks again the first time it uses GitHub. |
| Atlassian, Figma, Miro or Canva show "needs authentication" | Expected until the user signs in: Claude Code `/mcp` > Authenticate, Codex `codex mcp login <name>`, Cursor Settings > Tools & MCP > Connect. |
| Sign-in is refused by Atlassian, Miro or Canva | The company admin may need to allow the app for the workspace. |
| A server is blocked by company policy | Ask the IT or security team to allow it; do not work around it. |
| `... is not valid JSON` | The script will not overwrite a broken file. Fix it (or restore a `.bak-*` copy) and re-run. |

## Skills

| Symptom | Cause and fix |
|---|---|
| A skill is "already installed" but is not the one from `anthropics/skills` | Any folder with that name in `~/.claude/skills` counts. It is left alone on purpose. |
| "could not download the skills" | The network blocks `codeload.github.com`. Ask IT to allow it, then re-run. |
