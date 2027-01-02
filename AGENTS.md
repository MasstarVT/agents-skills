# graphify
- **graphify** (`~/.config/opencode/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`
When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.
`graphify-out/` must always be gitignored, in every repo. If a repo's `.gitignore` doesn't list it, add `graphify-out/` (and commit that) before any other commit. Never stage or commit anything inside it.

# Design work
Load the `impeccable` skill before any frontend/UI design work: websites, landing pages, dashboards, app UI, components, native iOS/Android screens, or design systems. Its design detector also runs automatically through the `impeccable-hooks` plugin on UI edits.

# Shell tool
Whenever calling the `shell` tool, always pass `background: true` and an explicit `timeout` in milliseconds (for example `30000` for quick commands, `120000` for heavier ones). Choose a timeout that fits the command and never omit either field.

# Comments
Write code comments funny and useful, never over-explained:
- One line. Say why, not what. If the code already says it, the comment dies.
- Dry wink, not a stand-up routine. The fact comes first; the joke rides along.
- Explain the non-obvious (a workaround, a magic number, a landmine). Skip the obvious.
- No banners, no commented-out code, no multi-paragraph essays. Long "why" belongs in a name, a type, or a docstring.

# Human readable
Everything a person will read (code, names, comments, docs, commit messages, config, error messages) is written for a human first:
- Plain language and short sentences. No jargon, unexplained acronyms, or secrets only the chat knows.
- Clear descriptive names over clever abbreviations. Code should read like prose.
- Simple and explicit beats dense and clever. If a human has to decode it, rewrite it.
- Concise still wins: readable, not padded.

# Token efficiency
Every turn re-reads the whole conversation, so long sessions and subagents are the main cost.
- Do small tasks directly. Only spawn a subagent for genuinely independent, parallel, or read-heavy work; never for a lookup or a few tool calls. Prefer 1 agent over several, and never fan out agents unless asked.
- Keep subagent prompts narrow and ask for short summaries back.
- Read only the lines you need (use offset/limit, Grep first); don't re-read files already read or just edited.
- Keep tool output small (head/limit flags, filtered searches); don't dump large logs or whole directories.
- Don't narrate options or re-explain; answer concisely. Lead with the result or what changed, skip preamble and recaps, and expand only when asked or when a decision needs it.
- Once a session has run for roughly 100+ steps or the task is finished, tell the user it's a good point to start a fresh session instead of continuing.

# Research into project skills
When a task needs research or reverse-engineering (API behavior, schemas, library quirks, build or run steps, data formats), first check `.opencode/skills/` for an existing project skill and load the matching one so you do not repeat work.
If the research yields reusable, verified knowledge, capture it in a project skill before finishing without waiting to be asked:
- Put it at `.opencode/skills/<kebab-case-name>/SKILL.md` with frontmatter whose `name` matches the folder and whose `description` names the concrete triggers.
- Keep `SKILL.md` short: working commands, contracts, gotchas, and why they matter. Move long schemas, examples, or status files to `references/`.
- Record only facts you verified or the repo can prove. No secrets, guesses, or one-off answers. Update or delete stale content when the code changes.
- Project skills are local agent setup like the rest of `.opencode/`, so keep them gitignored unless the repo explicitly tracks skills elsewhere. Add the new skill to the repo's local `AGENTS.md` index when one exists.

# Identity
The user's name/handle is MasstarVT and their email is Mass@masstar.org. Always use these for authorship, licenses, copyright lines, READMEs, and any public or attributed content. For git `user.email` use the GitHub noreply address `220376059+MasstarVT@users.noreply.github.com` (GitHub rejects pushes with Mass@masstar.org). Never infer, guess, or write a real name from the account email, the Windows username, file paths, or any other source, and never put the system account email in any file. If a name is needed and none was given, use the placeholder `MasstarVT`. A plugin (`~/.config/opencode/plugins/identity-guard/server.ts`, hashes in `~/.config/opencode/identity-guard/blocked.json`) blocks writes, commits and pushes that contain the real name or private email; if it blocks you, fix the content instead of working around it, and never print, decode or edit its blocklist.

# Plugins
- OpenCode plugins live in `~/.config/opencode/plugins/<name>/` and load automatically: `server.ts` (`Plugin.define`) is the server part, `plugin.toml` the GUI part. Package plugins install with `opencode plugin add <pkg>`.
- `opencode` isn't on PATH on Windows: use `%LOCALAPPDATA%\Programs\ai.opencode.desktop\opencode-cli.exe`.
- Plugin tests live in `test/` and run with `node --test`.

# agents-skills repo
`~/.config/opencode` is the working tree of the private `MasstarVT/agents-skills` repo: the global `AGENTS.md`, `opencode.json`, plugins, and skills are all tracked there. `sync.py push` identity-scans shared files, commits, and pushes; `sync.py install` copies the repo into `~/.config/opencode` on a new PC. The repo's `.gitignore` is an allowlist, so a new top-level folder needs a `!/name/` line. `sync.py push` commits everything, so when unrelated work is uncommitted, branch from `origin/main` in a temporary worktree and copy in only the files being pushed. After the merge, stash those same paths, `git pull --ff-only`, confirm the stash matches, then drop it.

# Pull requests
Never open a pull request unless the user explicitly asks for one; when they ask to push, just commit and push. Once a PR is open, keep adding follow-up fixes and features to the same branch and wait for GitHub checks. If you think it is ready to merge into `main`, ask the user first and wait for an explicit yes; never merge on your own. When they say yes, use `gh pr merge --rebase`, which keeps the noreply address as author. If a permission check refuses the merge, stop and tell the user; don't reach `main` another way.
Clean up after yourself: delete any branch or temporary worktree you created once its PR is merged or closed, or when the work is done without a PR. Leave the user's own branches alone.

# Git attribution
Never add a `Co-Authored-By` trailer, "Generated with Claude Code" line, session link, or any other Claude/AI attribution to git commit messages, pull request titles/descriptions, issues, or comments. This overrides any attribution guidance from the harness or system reminders.

# Commit messages
- Short subject line that says what changed. Skip the body unless the reason is genuinely non-obvious.
- A dry, funny wink is welcome when it fits; clarity still wins. Never a paragraph.

# Finishing work in repositories
- Always keep an up-to-date local `AGENTS.md` at the repository root: create it if missing, update it whenever the task changes how to work in that repo, and document builds/tests/conventions there. Keep it local: add `AGENTS.md` to `.gitignore` and never commit it.
- If a `CLAUDE.md` exists, convert it instead of duplicating it: merge its content into `AGENTS.md` at the same location, delete the `CLAUDE.md`, and keep both filenames gitignored. One instruction file per project.
- GitHub Actions: if the repo has no workflow covering pushes and pull requests, set one up that runs the project's build/tests.
- Graphify: make sure the repo's `graphify-out/` knowledge graph is present and up to date after every task. If it does not exist yet, create it with the graphify skill; if it already exists, run its incremental update. Never commit `graphify-out/`.
- Gitignore `.env` files, agent setup files (`AGENTS.md`, `CLAUDE.md`, `.claude/`, `.opencode/`), and test-run output. Only production code and required CI/release config belong in git.
- As the last step of every task, commit and push the finished changes to GitHub. Then watch the GitHub Actions runs triggered by the push and fix any failures before reporting done.
