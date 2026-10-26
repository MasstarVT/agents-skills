#!/usr/bin/env python3
"""Sync ~/.claude (skills, agents, hooks, CLAUDE.md, settings) between PCs through the claude-skills repo.

~/.claude is itself the git working tree; .gitignore allowlists what is shared. settings.json holds
machine paths, so the repo carries settings.template.json with {{PYTHON}} and {{HOME}} tokens instead.

  python ~/.claude/sync.py pull           git pull, then render settings.json from the template
  python ~/.claude/sync.py push [msg]     capture settings, identity-scan, commit, push
  python ~/.claude/sync.py render         template -> settings.json (local-only keys are kept)
  python ~/.claude/sync.py capture        settings.json -> template
  python ~/.claude/sync.py check          identity-scan every shared file
"""
import json
import os
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

HOME = str(Path.home())
CLAUDE = Path(HOME) / ".claude"
SETTINGS = CLAUDE / "settings.json"
TEMPLATE = CLAUDE / "settings.template.json"
WIN = os.name == "nt"
PY_RE = re.compile(r'"[^"]*python(?:3(?:\.\d+)?)?(?:\.exe)?"', re.I)
HOME_RE = re.compile(re.escape(HOME), re.I if WIN else 0)


def walk(obj, fn):
    if isinstance(obj, str):
        return fn(obj)
    if isinstance(obj, dict):
        return {k: walk(v, fn) for k, v in obj.items()}
    if isinstance(obj, list):
        return [walk(v, fn) for v in obj]
    return obj


def tokenize(s):
    s = PY_RE.sub(lambda m: '"{{PYTHON}}"', s)
    return HOME_RE.sub(lambda m: "{{HOME}}", s)


def fill(s):
    if "{{" not in s:
        return s
    out = s.replace("{{PYTHON}}", sys.executable).replace("{{HOME}}", HOME)
    return out if WIN else out.replace("\\", "/")


def read_json(p):
    with open(p, encoding="utf-8") as f:
        return json.load(f)


def write_json(p, data):
    with open(p, "w", encoding="utf-8", newline="\n") as f:
        json.dump(data, f, indent=2, ensure_ascii=False)
        f.write("\n")


def git(*args, capture=False):
    r = subprocess.run(["git", "-C", str(CLAUDE), *args], text=True,
                       capture_output=capture)
    if r.returncode:
        sys.exit(f"git {' '.join(args)} failed")
    return r.stdout if capture else ""


def capture():
    write_json(TEMPLATE, walk(read_json(SETTINGS), tokenize))
    print("captured settings.json -> settings.template.json")


def render():
    tpl = walk(read_json(TEMPLATE), fill)
    cur = read_json(SETTINGS) if SETTINGS.exists() else {}
    merged = {**cur, **tpl}
    if merged == cur:
        print("settings.json already matches the template")
        return
    if SETTINGS.exists():
        shutil.copy2(SETTINGS, SETTINGS.with_name("settings.json.bak-sync"))
    write_json(SETTINGS, merged)
    print("rendered settings.template.json -> settings.json (old copy: settings.json.bak-sync)")


def guard():
    """The identity guard's own matcher and blocklist, or None when the guard is inactive here."""
    sys.path.insert(0, str(CLAUDE / "hooks"))
    try:
        import identity_guard
        any_set, _ = identity_guard.load()
    except Exception:
        return None
    return (identity_guard.hit, any_set) if any_set else None


def check(files=None):
    g = guard()
    if not g:
        print("WARNING: the identity guard is inactive on this PC: ~/.claude/identity-guard/blocked.json "
              "is missing. Copy it from your other PC before pushing.")
        return False
    hit, any_set = g
    if files is None:
        files = git("ls-files", "-co", "--exclude-standard", capture=True).splitlines()
    bad = []
    for f in files:
        try:
            text = (CLAUDE / f).read_bytes().decode("utf-8", "ignore")
        except OSError:
            continue
        if hit(f, any_set) or hit(text, any_set):
            bad.append(f)
    if bad:
        print("BLOCKED: these files contain the real name or private email:\n  " + "\n  ".join(bad))
        return False
    print(f"identity check passed ({len(files)} files)")
    return True


def push(msg):
    capture()
    git("add", "-A")
    staged = git("diff", "--cached", "--name-only", "--diff-filter=d", capture=True).splitlines()
    if staged or git("diff", "--cached", "--name-only", capture=True).strip():
        if not check(staged):
            git("reset", "-q")
            sys.exit(1)
        git("commit", "-q", "-m", msg)
    git("push")


def pull():
    git("pull", "--rebase", "--autostash")
    render()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "push":
        push(" ".join(sys.argv[2:]) or f"Sync Claude config {date.today()}")
    elif cmd == "pull":
        pull()
    elif cmd == "render":
        render()
    elif cmd == "capture":
        capture()
    elif cmd == "check":
        sys.exit(0 if check() else 1)
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
