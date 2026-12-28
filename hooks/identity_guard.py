#!/usr/bin/env python3
"""PreToolUse hook: never let the user's real name or private email be written, committed or pushed.

Blocked words are stored only as SHA-256 hashes in blocked.json, under
~/.config/opencode/identity-guard or the older ~/.claude/identity-guard, so this file and that one
never contain the name in plain text.

  content tools (Write/Edit/NotebookEdit/Artifact): scan everything being written
  git commit/tag/push/config/filter-branch via Bash: scan the command, the repo's configured
      identity, and (for push) the author/committer of every commit about to be pushed
"""
import hashlib
import json
import os
import re
import subprocess
import sys

def _guard_dir():
    home = os.path.expanduser("~")
    for rel in ((".config", "opencode", "identity-guard"), (".claude", "identity-guard")):
        path = os.path.join(home, *rel)
        if os.path.exists(os.path.join(path, "blocked.json")):
            return path
    return os.path.join(home, ".config", "opencode", "identity-guard")

DIR = _guard_dir()
TOKEN = re.compile(r"[a-z0-9]+")
GIT_RE = re.compile(r"\bgit\b[^|;&\n]*\b(commit|tag|push|config|filter-branch|filter-repo|rebase|am|merge)\b|\bgh\s+(pr|issue|repo|release)\b")


def h(s):
    return hashlib.sha256(s.encode()).hexdigest()


def load():
    try:
        with open(os.path.join(DIR, "blocked.json")) as f:
            d = json.load(f)
        return set(d.get("any", [])), set(d.get("identity_only", []))
    except Exception:
        return set(), set()


def tokens(text):
    return set(TOKEN.findall(text.lower()))


def strings(obj, skip=("file_path", "path")):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for k, v in obj.items():
            if k in skip:
                continue
            yield from strings(v, skip)
    elif isinstance(obj, list):
        for v in obj:
            yield from strings(v, skip)


def hit(text, any_set, ident_set=frozenset()):
    return any(h(t) in any_set or h(t) in ident_set for t in tokens(text))


def git(cwd, *args):
    try:
        return subprocess.run(["git", *args], cwd=cwd or None, capture_output=True, text=True, timeout=15).stdout
    except Exception:
        return ""


def deny(msg):
    json.dump({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": "deny",
                                       "permissionDecisionReason": msg}}, sys.stdout)
    sys.exit(0)


def main():
    any_set, ident_set = load()
    if not any_set:
        return
    try:
        data = json.load(sys.stdin)
    except Exception:
        return
    tool, inp, cwd = data.get("tool_name", ""), data.get("tool_input") or {}, data.get("cwd")
    reason = "Identity guard: this would expose the user's real name or private email. Use MasstarVT / the noreply address instead. Never write, commit or push the real name."

    if tool in ("Write", "Edit", "MultiEdit", "NotebookEdit", "Artifact"):
        if any(hit(s, any_set) for s in strings(inp)):
            deny(reason)
    elif tool in ("Bash", "PowerShell"):
        cmd = inp.get("command", "")
        if not GIT_RE.search(cmd):
            return
        if hit(cmd, any_set):
            deny(reason)
        ident = git(cwd, "config", "user.name") + " " + git(cwd, "config", "user.email")
        if hit(ident, any_set, ident_set):
            deny("Identity guard: this repo's git user.name/user.email is the real identity. Fix it with git config user.name MasstarVT before committing or pushing.")
        if re.search(r"\bgit\b[^|;&\n]*\bpush\b", cmd):
            authors = git(cwd, "log", "--all", "--not", "--remotes", "--format=%an %ae %cn %ce")
            if hit(authors, any_set, ident_set):
                deny("Identity guard: commits about to be pushed have the real name/email as author or committer. Rewrite them to MasstarVT first.")


if __name__ == "__main__":
    main()
