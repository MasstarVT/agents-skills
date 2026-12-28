# agents-skills

My shared agent setup, synced between PCs. OpenCode is the main harness now; the repo also keeps the skills, subagents, hooks and mods used by the older Claude setup.

The working tree is `~/.claude`. OpenCode reads its shared files from `opencode/` in this repo, which mirror to `~/.config/opencode`. `.gitignore` is an allowlist, so sessions, history, caches, project memory and secrets never leave the machine.

| Synced | Repo path | Installed to |
| --- | --- | --- |
| Global instructions | `AGENTS.md` | `~/.config/opencode/AGENTS.md` and `~/.claude/AGENTS.md` |
| OpenCode config | `opencode/opencode.json` | `~/.config/opencode/opencode.json` |
| OpenCode plugins: graphify, identity-guard, impeccable-hooks, progress-bar | `opencode/plugins/` | `~/.config/opencode/plugins/` |
| OpenCode skills: graphify, impeccable | `opencode/skills/` | `~/.config/opencode/skills/` |
| Skills: graphify, impeccable, mixitup, security-audit, synced, unity-mcp-skill | `skills/` | `~/.claude/skills/` |
| Subagents: the impeccable agents | `agents/` | `~/.claude/agents/` |
| Hooks: identity guard, memory size guard, graphify refresh | `hooks/` | `~/.claude/hooks/` |
| Mods: progress bar above the prompt | `mods/` | `~/.claude/mods/` |
| Claude settings template | `settings.template.json` | `~/.claude/settings.json` |

**Not synced:** project memory (`projects/*/memory`), desktop scheduled tasks, plans, `~/.config/opencode/service.json`, and the identity blocklist `~/.config/opencode/identity-guard/blocked.json`.

## Install on a new PC

Say "install everything in this repo", or run:

```powershell
gh auth login
gh auth setup-git
git clone https://github.com/MasstarVT/agents-skills.git "$HOME\.claude"
python "$HOME\.claude\sync.py" install
```

Then copy `~/.config/opencode/identity-guard/blocked.json` from the old PC. Without it the identity guard does nothing, and `sync.py push` refuses to run. Restart OpenCode.

`install` copies the repo's files into `~/.claude` and `~/.config/opencode`, and renders `settings.json` with this PC's paths. OpenCode downloads the pstack plugin listed in `opencode/opencode.json` on startup. Optional: `pip install graphifyy` for graphify, and Ollama with `qwen3.5:9b` for community naming.

## Day to day

```powershell
python $HOME\.claude\sync.py pull           # get changes from the other PC and install them
python $HOME\.claude\sync.py push "message" # capture this PC's config, commit and push
```

`push` captures `settings.json` into the template and mirrors `AGENTS.md`, `opencode.json`, `plugins/` and `skills/` from `~/.config/opencode` into the repo, then identity-scans, commits and pushes. `pull` pulls and then installs. `python sync.py check` scans every shared file, and `python sync.py capture` captures without committing.

## Legacy Claude setup

`mods/` is a folder marketplace, `masstar-mods`, so Claude Code reads each mod straight from this repo and an edit there reaches a session when it next starts. A new mod is a folder in `mods/` plus an entry in `mods/.claude-plugin/marketplace.json`. The template registers the marketplace and enables the mods. If a PC doesn't pick one up:

```powershell
claude plugin install progress-bar@masstar-mods --scope user
```
