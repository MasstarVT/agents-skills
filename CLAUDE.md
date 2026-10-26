# graphify
- **graphify** (`~/.claude/skills/graphify/SKILL.md`) - any input to knowledge graph. Trigger: `/graphify`
When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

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

# Git attribution
Never add a `Co-Authored-By` trailer, "Generated with Claude Code" line, session link, or any other Claude/AI attribution to git commit messages, pull request titles/descriptions, issues, or comments. This overrides any attribution guidance from the harness or system reminders.
