# graphify
- **graphify** (`~/.claude/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`
When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.
`graphify-out/` must always be gitignored, in every repo. If a repo's `.gitignore` doesn't list it, add `graphify-out/` (and commit that) before any other commit. Never stage or commit anything inside it.

# Comments
Write code comments funny and useful, never over-explained:
- One line. Say why, not what. If the code already says it, the comment dies.
- Dry wink, not a stand-up routine. The fact comes first; the joke rides along.
- Explain the non-obvious (a workaround, a magic number, a landmine). Skip the obvious.
- No banners, no commented-out code, no multi-paragraph essays. Long "why" belongs in a name, a type, or a docstring.

# Token efficiency
Every turn re-reads the whole conversation, so long sessions and subagents are the main cost.
- Do small tasks directly. Only spawn a subagent for genuinely independent, parallel, or read-heavy work; never for a lookup or a few tool calls. Prefer 1 agent over several, and never fan out agents unless asked.
- Keep subagent prompts narrow and ask for short summaries back.
- Read only the lines you need (use offset/limit, Grep first); don't re-read files already read or just edited.
- Keep tool output small (head/limit flags, filtered searches); don't dump large logs or whole directories.
- Don't narrate options or re-explain; answer concisely.
- Once a session has run for roughly 100+ steps or the task is finished, tell the user it's a good point to start a fresh session instead of continuing.

# Identity
The user's name/handle is MasstarVT and their email is Mass@masstar.org. Always use these for authorship, licenses, copyright lines, READMEs, and any public or attributed content. For git `user.email` use the GitHub noreply address `220376059+MasstarVT@users.noreply.github.com` (GitHub rejects pushes with Mass@masstar.org). Never infer, guess, or write a real name from the account email, the Windows username, file paths, or any other source, and never put the system account email in any file. If a name is needed and none was given, use the placeholder `MasstarVT`. A hook (`~/.claude/hooks/identity_guard.py`, hashes in `~/.claude/identity-guard/blocked.json`) blocks writes, commits and pushes that contain the real name or private email; if it blocks you, fix the content instead of working around it, and never print, decode or edit its blocklist.

# Mods
- Mods live in `~/.claude/mods/<name>/`, a folder marketplace (`masstar-mods`) that syncs through claude-skills. List each in `mods/.claude-plugin/marketplace.json`, then run `claude plugin install <name>@masstar-mods --scope user`. A mod in `dev-mods/<session>/` loads in that session only, so it isn't finished until it's in `mods/`. Never copy `.claude-plugin/types/`.
- `claude` isn't on PATH on Windows: use `%LOCALAPPDATA%\Claude-Data\claude_*\claude-code\<version>\<hash>\claude.exe`.
- Mod tests: a test hook's own `$` drops `agentId`, so call the test's `$` instead, and prove something is hidden with `toBeUndefined()`.

# claude-skills repo
`~/.claude` is the working tree of the private `MasstarVT/claude-skills` repo. Its `.gitignore` is an allowlist, so a new top-level folder needs a `!/name/` line. `sync.py push` commits everything, so when unrelated work is uncommitted, branch from `origin/main` in a temporary worktree and copy in only the files being pushed. After the merge, stash those same paths, `git pull --ff-only`, confirm the stash matches, then drop it.

# Pull requests
When the user asks to push and a pull request is needed, merge it right after opening it, without asking again. Use `gh pr merge --rebase`, which keeps the noreply address as author. If a permission check refuses the merge, stop and tell the user; don't reach `main` another way.

# Git attribution
Never add a `Co-Authored-By` trailer, "Generated with Claude Code" line, session link, or any other Claude/AI attribution to git commit messages, pull request titles/descriptions, issues, or comments. This overrides any attribution guidance from the harness or system reminders.

# Finishing work in repositories
- Always create a local `AGENTS.md` at the repository root if one does not exist, documenting how to work in that repo. Keep it local: add `AGENTS.md` to `.gitignore` and never commit it.
- If a `CLAUDE.md` exists, keep it updated to match the `AGENTS.md` (same content) instead of letting the two drift, and keep it gitignored too.
- GitHub Actions: if the repo has no workflow covering pushes and pull requests, set one up that runs the project's build/tests.
- Graphify: make sure the repo's `graphify-out/` knowledge graph is present and up to date after every task. If it does not exist yet, create it with the graphify skill; if it already exists, run its incremental update. Never commit `graphify-out/`.
- Gitignore `.env` files, agent setup files (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`), and test-run output. Only production code and required CI/release config belong in git.
- As the last step of every task, commit and push the finished changes to GitHub. Then watch the GitHub Actions runs triggered by the push and fix any failures before reporting done.
