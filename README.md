# agents-skills

My OpenCode setup, synced between PCs: global instructions, config, plugins and skills.

The repo's working tree **is** `~/.config/opencode`. Its `.gitignore` is an allowlist, so local service data, the identity blocklist and caches never leave the machine.

| Synced | Path |
| --- | --- |
| Global instructions | `AGENTS.md` |
| OpenCode config | `opencode.json` |
| Plugins: graphify, identity-guard, impeccable-hooks, progress-bar | `plugins/` |
| Skills: graphify, impeccable, mixitup, security-audit, synced, unity-mcp-skill | `skills/` |
| Sync helper | `sync.py` |

**Not synced:** `identity-guard/blocked.json` (the identity guard's hash blocklist) and `service.json`.

## Install on a new PC

Say "install everything in this repo", or run:

```powershell
gh auth login
gh auth setup-git
git clone https://github.com/MasstarVT/agents-skills.git "$HOME\.config\opencode"
```

Then copy `identity-guard/blocked.json` from the old PC to `~/.config/opencode/identity-guard/blocked.json` and restart OpenCode. Without it the identity guard does nothing and `sync.py push` refuses to run.

Restarting OpenCode downloads the pstack plugin listed in `opencode.json` on startup. Optional: `pip install graphifyy` for graphify, and Ollama with `qwen3.5:9b` for community naming.

If the repo is cloned somewhere else, run `python sync.py install` to copy it into `~/.config/opencode`.

## Day to day

```powershell
python $HOME\.config\opencode\sync.py pull           # get changes from the other PC
python $HOME\.config\opencode\sync.py push "message" # identity-scan, commit and push
```

`push` stages everything, scans the changed files with the identity guard's blocklist, commits and pushes. `pull` pulls and re-installs local files. `python sync.py check` scans every shared file without committing.

## Plugin tests

Plugin tests live beside their plugins and run with `node --test`:

```powershell
node --test "$HOME\.config\opencode\plugins\identity-guard\guard.test.ts" "$HOME\.config\opencode\plugins\impeccable-hooks\test\hook.test.ts" "$HOME\.config\opencode\plugins\progress-bar\test\activity.test.ts"
```
