# agents-skills

My agent setup, shared between PCs: skills, subagents, hooks, the global `AGENTS.md` and settings. Claude Code is no longer my main harness, but the repo keeps its hooks and mods alongside the skills.

This repo's working tree **is** `~/.claude`. Its `.gitignore` is an allowlist, so sessions, history,
caches, project memory and the real `settings.json` never leave the machine. The root `AGENTS.md` is the shared copy of the global instructions at `~/.config/opencode/AGENTS.md`.

| Synced | Where |
| --- | --- |
| Skills: graphify, impeccable, mixitup, security-audit, synced, unity-mcp-skill | `skills/` |
| Subagents: the impeccable agents | `agents/` |
| Hooks: identity guard, memory size guard, graphify refresh | `hooks/` |
| Mods: progress bar above the prompt | `mods/` |
| Global instructions | `AGENTS.md` |
| Settings: hooks wiring, attribution off, plugin marketplaces, advisor model, notifications | `settings.template.json` |

`settings.json` has machine paths in its hook commands, so the repo keeps a template with `{{PYTHON}}`
and `{{HOME}}` tokens. `sync.py render` fills them in for the PC it runs on. Plugins come back through
`extraKnownMarketplaces` / `enabledPlugins` in that template; the marketplace clones under `plugins/`
are re-downloaded by Claude Code.

**Not synced:** project memory (`projects/*/memory`, keyed by drive path and holds identity notes),
desktop scheduled tasks, plans, and `~/.config/opencode/identity-guard/blocked.json`.

## New PC

Prerequisites: Git, Python 3.8+, GitHub CLI. Optional: `pip install graphifyy` (the graphify hook skips
silently without it) and Ollama with `qwen3.5:9b` (community naming).

```powershell
gh auth login
gh auth setup-git
New-Item -ItemType Directory -Force "$HOME\.claude" | Out-Null
cd "$HOME\.claude"
git init -b main
git remote add origin https://github.com/MasstarVT/agents-skills.git
git fetch origin
git checkout -f --track origin/main
python sync.py render
```

`render` also sets this repo's git identity to MasstarVT and the GitHub noreply address if it is unset.

`checkout -f` replaces any same-named files already in `~/.claude`; skills that exist only on the new
PC are left alone and get pushed with the next `sync.py push`.

Then copy `~/.config/opencode/identity-guard/blocked.json` from the old PC (or `~/.claude/identity-guard/blocked.json` on older setups). Without it the identity guard does nothing, and `sync.py push` refuses to run. Restart your agent so it loads the hooks.

## Day to day

```powershell
python $HOME\.claude\sync.py pull           # get changes from the other PC
python $HOME\.claude\sync.py push "message" # send changes from this PC
```

`push` re-captures `settings.json` into the template, scans every changed file with the identity
guard's own blocklist, then commits and pushes. Installing a new skill is just dropping it in
`skills/` and running `push`.

## Mods

`mods/` is a folder marketplace, `masstar-mods`, so Claude Code reads each mod straight from this repo
and an edit there reaches a session when it next starts. A new mod is a folder in `mods/` plus an entry
in `mods/.claude-plugin/marketplace.json`.

The template registers the marketplace and enables the mods. If a PC doesn't pick one up:

```powershell
claude plugin install progress-bar@masstar-mods --scope user
```
