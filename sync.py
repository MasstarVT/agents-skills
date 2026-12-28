#!/usr/bin/env python3
"""Sync ~/.config/opencode between PCs through the agents-skills repo.

The repo's working tree is ~/.config/opencode: AGENTS.md, opencode.json, plugins/ and skills/ are
tracked. The identity blocklist (identity-guard/blocked.json) and service.json stay local.

  python sync.py push [msg]    identity-scan, commit, push
  python sync.py pull          git pull, then install
  python sync.py install       copy the repo's files into ~/.config/opencode (when cloned elsewhere)
  python sync.py check         identity-scan every shared file
"""
import hashlib
import json
import re
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

HOME = Path.home()
REPO = Path(__file__).resolve().parent
OPENCODE = HOME / ".config" / "opencode"
GUARD_DIRS = (OPENCODE / "identity-guard", HOME / ".claude" / "identity-guard")
SHARED_FILES = ("AGENTS.md", "opencode.json")
SHARED_DIRS = ("plugins", "skills")
NOREPLY = "220376059+MasstarVT@users.noreply.github.com"
INACTIVE = ("WARNING: the identity guard is inactive on this PC: copy blocked.json from your other PC to "
            "~/.config/opencode/identity-guard/blocked.json before pushing.")
TOKEN = re.compile(r"[a-z0-9]+")


def sha(text):
    return hashlib.sha256(text.encode()).hexdigest()


def load_blocklist():
    path = next((d / "blocked.json" for d in GUARD_DIRS if (d / "blocked.json").exists()), None)
    if not path:
        return None
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except Exception:
        return None
    any_set = set(data.get("any", []))
    ident_set = set(data.get("identity_only", []))
    return (any_set, ident_set) if any_set else None


def hits(text, any_set, ident_set=frozenset()):
    return any(sha(t) in any_set or sha(t) in ident_set for t in TOKEN.findall(text.lower()))


def git(*args, capture=False, check=True):
    r = subprocess.run(["git", "-C", str(REPO), *args], text=True, capture_output=capture)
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


def install():
    """Copy the repo's files into ~/.config/opencode when it is cloned somewhere else."""
    for name in SHARED_FILES:
        copy_file(REPO / name, OPENCODE / name)
    for name in SHARED_DIRS:
        mirror(REPO / name, OPENCODE / name)
    if REPO.resolve() == OPENCODE.resolve():
        print("~/.config/opencode already is this repo")
    else:
        print("installed AGENTS.md, opencode.json, plugins/ and skills/ -> ~/.config/opencode")
    print("Copy identity-guard/blocked.json from your other PC if it is missing, then restart OpenCode.")


def identity_ok(any_set, ident_set):
    """Same checks the identity guard runs on git push (it cannot see this script's git calls)."""
    who = " ".join(git("config", k, capture=True, check=False) for k in ("user.name", "user.email"))
    if hits(who, any_set, ident_set):
        print("BLOCKED: this repo's git user.name/user.email is the real identity. Fix it before committing.")
        return False
    authors = git("log", "--branches", "--not", "--remotes", "--format=%an %ae %cn %ce", capture=True, check=False)
    if hits(authors, any_set, ident_set):
        print("BLOCKED: unpushed commits have the real name/email as author or committer. Rewrite them first.")
        return False
    return True


def check(files=None):
    block = load_blocklist()
    if not block:
        print(INACTIVE)
        return False
    any_set, _ = block
    if files is None:
        files = git("ls-files", "-co", "--exclude-standard", capture=True).splitlines()
    bad = []
    for f in files:
        try:
            text = (REPO / f).read_bytes().decode("utf-8", "ignore")
        except OSError:
            continue
        if hits(f, any_set) or hits(text, any_set):
            bad.append(f)
    if bad:
        print("BLOCKED: these files contain the real name or private email:\n  " + "\n  ".join(bad))
        return False
    print(f"identity check passed ({len(files)} files)")
    return True


def push(msg):
    block = load_blocklist()
    if not block:
        sys.exit(INACTIVE)
    any_set, ident_set = block
    set_identity()
    if not identity_ok(any_set, ident_set):
        sys.exit(1)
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
    install()


def main():
    cmd = sys.argv[1] if len(sys.argv) > 1 else ""
    if cmd == "push":
        push(" ".join(sys.argv[2:]) or f"Sync OpenCode config {date.today()}")
    elif cmd == "pull":
        pull()
    elif cmd == "install":
        install()
    elif cmd == "check":
        sys.exit(0 if check() else 1)
    else:
        print(__doc__)


if __name__ == "__main__":
    main()
