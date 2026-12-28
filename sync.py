#!/usr/bin/env python3
"""Sync agent setup between PCs through the agents-skills repo.

The repo is the shared store: legacy Claude files (skills/, agents/, hooks/, mods/, AGENTS.md,
settings.template.json) and the OpenCode setup under opencode/ (opencode.json, plugins/, skills/).
`push` captures settings.json and the shared ~/.config/opencode files into the repo, identity-scans,
commits and pushes. `install` sets up a PC from the repo: copies files into ~/.claude and
~/.config/opencode and renders settings.json from the template.

  python sync.py install                 set up this PC from the repo
  python sync.py pull                    git pull, then install from the repo
  python sync.py push [msg]              capture this PC's config, identity-scan, commit, push
  python sync.py render                  settings.template.json -> ~/.claude/settings.json
  python sync.py capture                 settings.json -> settings.template.json
  python sync.py check                   identity-scan every shared file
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
REPO = Path(__file__).resolve().parent
CLAUDE = Path(HOME) / ".claude"
OPENCODE = Path(HOME) / ".config" / "opencode"
SETTINGS = CLAUDE / "settings.json"
TEMPLATE = REPO / "settings.template.json"
WIN = os.name == "nt"
PY_RE = re.compile(r'"[^"]*python(?:3(?:\.\d+)?)?(?:\.exe)?"', re.I)
HOME_RE = re.compile(re.escape(HOME), re.I if WIN else 0)
NOREPLY = "220376059+MasstarVT@users.noreply.github.com"
INACTIVE = ("WARNING: the identity guard is inactive on this PC: blocked.json is missing under "
            "~/.config/opencode/identity-guard or ~/.claude/identity-guard. Copy it from your other PC before pushing.")
LEGACY_DIRS = ("skills", "agents", "hooks", "mods", "commands", "rules", "output-styles")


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


def git(*args, capture=False, check=True):
    r = subprocess.run(["git", "-C", str(REPO), *args], text=True,
                       capture_output=capture)
    if r.returncode and check:
        sys.exit(f"git {' '.join(args)} failed")
    return r.stdout if capture else ""


def copy_file(src, dst):
    """Copy one file, skipping when source and destination are the same path."""
    if not src.exists() or src.resolve() == dst.resolve():
        return
    dst.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(src, dst)


def mirror(src, dst):
    """Make dst an exact copy of src (files and folders), creating dst if needed."""
    if not src.exists() or src.resolve() == dst.resolve():
        return
    dst.mkdir(parents=True, exist_ok=True)
    names = {item.name for item in src.iterdir()}
    for existing in dst.iterdir():
        if existing.name in names:
            continue
        if existing.is_dir() and not existing.is_symlink():
            shutil.rmtree(existing)
        else:
            existing.unlink()
    for item in src.iterdir():
        target = dst / item.name
        if item.is_dir():
            mirror(item, target)
        else:
            copy_file(item, target)


def set_identity():
    """Commit as MasstarVT with the GitHub noreply address (GitHub rejects the private one)."""
    if not (REPO / ".git").exists():
        return
    for key, val in (("user.name", "MasstarVT"), ("user.email", NOREPLY)):
        if not git("config", "--local", key, capture=True, check=False).strip():
            git("config", "--local", key, val)


def capture():
    write_json(TEMPLATE, walk(read_json(SETTINGS), tokenize))
    print("captured settings.json -> settings.template.json")


def capture_opencode():
    """Copy the shared OpenCode config into the repo: global AGENTS.md, opencode.json, plugins, skills."""
    if not OPENCODE.exists():
        return
    copy_file(OPENCODE / "AGENTS.md", REPO / "AGENTS.md")
    shared = REPO / "opencode"
    shared.mkdir(exist_ok=True)
    copy_file(OPENCODE / "opencode.json", shared / "opencode.json")
    for name in ("plugins", "skills"):
        mirror(OPENCODE / name, shared / name)
    print("captured ~/.config/opencode shared files -> AGENTS.md and opencode/")


def render():
    set_identity()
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


def install_opencode():
    """Copy the repo's OpenCode setup into ~/.config/opencode, keeping local-only files."""
    copy_file(REPO / "AGENTS.md", OPENCODE / "AGENTS.md")
    shared = REPO / "opencode"
    if not shared.exists():
        return
    copy_file(shared / "opencode.json", OPENCODE / "opencode.json")
    for name in ("plugins", "skills"):
        mirror(shared / name, OPENCODE / name)
    print("installed AGENTS.md, opencode.json, plugins/ and skills/ -> ~/.config/opencode")


def install():
    """Set up this PC from the repo: legacy ~/.claude files, settings.json and ~/.config/opencode."""
    set_identity()
    render()
    for name in LEGACY_DIRS:
        if (REPO / name).exists():
            mirror(REPO / name, CLAUDE / name)
    copy_file(REPO / "AGENTS.md", CLAUDE / "AGENTS.md")
    install_opencode()
    print("install done. Copy blocked.json from your other PC if it is missing; then restart OpenCode.")


def guard():
    """The identity guard's own matcher and blocklist, or None when the guard is inactive here."""
    sys.path.insert(0, str(REPO / "hooks"))
    try:
        import identity_guard
        any_set, ident_set = identity_guard.load()
    except Exception:
        return None
    return (identity_guard.hit, any_set, ident_set) if any_set else None


def identity_ok(g):
    """Same commit-identity checks the guard runs on `git push` (it can't see this script's git calls)."""
    hit, any_set, ident_set = g
    who = " ".join(git("config", k, capture=True, check=False) for k in ("user.name", "user.email"))
    if hit(who, any_set, ident_set):
        print("BLOCKED: this repo's git user.name/user.email is the real identity. Unset them and run sync.py render.")
        return False
    authors = git("log", "--branches", "--not", "--remotes", "--format=%an %ae %cn %ce", capture=True, check=False)
    if hit(authors, any_set, ident_set):
        print("BLOCKED: unpushed commits have the real name/email as author or committer. Rewrite them first.")
        return False
    return True


def check(files=None, g=None):
    g = g or guard()
    if not g:
        print(INACTIVE)
        return False
    hit, any_set, _ = g
    if files is None:
        files = git("ls-files", "-co", "--exclude-standard", capture=True).splitlines()
    bad = []
    for f in files:
        try:
            text = (REPO / f).read_bytes().decode("utf-8", "ignore")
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
    g = guard()
    if not g:
        sys.exit(INACTIVE)
    set_identity()
    if not identity_ok(g):
        sys.exit(1)
    capture()
    capture_opencode()
    git("add", "-A")
    staged = git("diff", "--cached", "--name-only", "--diff-filter=d", capture=True).splitlines()
    if staged or git("diff", "--cached", "--name-only", capture=True).strip():
        if not check(staged, g):
            git("reset", "-q")
            sys.exit(1)
        git("commit", "-q", "-m", msg)
    git("push")


def pull():
    capture()  # so local settings edits ride the rebase instead of being overwritten by render()
    git("pull", "--rebase", "--autostash")
    install()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "push":
        push(" ".join(sys.argv[2:]) or f"Sync agent config {date.today()}")
    elif cmd == "pull":
        pull()
    elif cmd == "install":
        install()
    elif cmd == "render":
        render()
    elif cmd == "capture":
        capture()
        capture_opencode()
    elif cmd == "check":
        sys.exit(0 if check() else 1)
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
