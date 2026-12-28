"""SessionStart/SessionEnd hook: build or refresh the project's graphify graph, then name its communities with Haiku.

`graphify update <dir>` re-extracts code with no LLM calls and creates graphify-out/ when missing.
Community names come only from Claude Haiku, through the signed-in Claude CLI. A community still carrying
graphify's fallback name (its most-connected node) gets named when the CLI is signed in; otherwise naming
waits for a later session. Everything runs in a background worker so ending a session never waits on it.
"""
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
from datetime import datetime
from pathlib import Path

CLAUDE_MODEL = "haiku"
LEAN_FLAGS = '--system-prompt "Do exactly what the message asks." --tools "" --setting-sources "" --strict-mcp-config --disable-slash-commands'
BRAINVAULT = Path(r"E:\Github\brainvault")


def project_dir():
    d = os.environ.get("CLAUDE_PROJECT_DIR")
    if not d:
        try:
            d = json.load(sys.stdin).get("cwd")
        except Exception:
            d = None
    return Path(d).resolve() if d else None


def should_skip(d):
    home = Path.home().resolve()
    claude_dir = home / ".claude"
    # Never graph a drive root, the home folder itself, or Claude's own config folder.
    if d.parent == d or d == home or d == claude_dir or claude_dir in d.parents:
        return True
    # Nor a folder marked with .nograph, or anything inside an Obsidian vault (notes, not code).
    return (d / ".nograph").exists() or any((p / ".obsidian").is_dir() for p in (d, *d.parents))


def spawn_hidden(args):
    kwargs = dict(stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, close_fds=True)
    if os.name != "nt":
        return subprocess.Popen(args, start_new_session=True, **kwargs)
    hidden = subprocess.CREATE_NO_WINDOW | subprocess.CREATE_NEW_PROCESS_GROUP
    try:
        # Break away from Claude Code's job so the work survives the session closing.
        return subprocess.Popen(args, creationflags=hidden | 0x01000000, **kwargs)
    except OSError:
        return subprocess.Popen(args, creationflags=hidden, **kwargs)


def run_quiet(args, env=None):
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, creationflags=flags, env=env).returncode


def claude_exe():
    """The Claude CLI. On Windows the desktop app keeps it off PATH, in a folder that changes with every update."""
    found = shutil.which("claude")
    if found:
        return found
    copies = glob.glob(os.path.join(os.environ.get("LOCALAPPDATA", ""), "Claude-Data", "claude_*", "claude-code", "*", "*", "claude.exe"))
    return max(copies, key=os.path.getmtime, default=None)


def claude_env():
    """Put the CLI on PATH for what we start, and stop the `claude -p` calls it makes from firing this hook."""
    env = dict(os.environ, GRAPHIFY_AUTOSTART="off")
    exe = claude_exe()
    if exe:
        env["PATH"] = os.path.dirname(exe) + os.pathsep + env.get("PATH", "")
    return env


def naming_env(folder):
    """claude_env(), with a wrapper in `folder` as the `claude` that graphify finds.

    graphify can't pass flags to the CLI, and without these each naming call loads the whole CLI context.
    The wrapper also leaves the project, so a project CLAUDE.md isn't loaded either. Only for `graphify label`:
    it can't carry the multi-line prompts brainvault sends.
    """
    exe, env = claude_exe(), claude_env()
    if exe:
        if os.name == "nt":
            Path(folder, "claude.cmd").write_text('@cd /d "%%~dp0"\n@"%s" %%* %s\n' % (exe, LEAN_FLAGS), encoding="utf-8")
        else:
            wrapper = Path(folder, "claude")
            wrapper.write_text('#!/bin/sh\ncd "$(dirname "$0")"\nexec "%s" "$@" %s\n' % (exe, LEAN_FLAGS), encoding="utf-8")
            wrapper.chmod(0o755)
        env["PATH"] = folder + os.pathsep + env["PATH"]
    return env


def name_communities(exe, d, *more):
    folder = tempfile.mkdtemp(prefix="graphify-naming-")
    try:
        return run_quiet([exe, "label", str(d), "--backend=claude-cli", "--model=" + CLAUDE_MODEL, *more], env=naming_env(folder))
    finally:
        shutil.rmtree(folder, ignore_errors=True)


def claude_ready():
    """True when the CLI is signed in. `claude auth status` prints JSON, and exits 1 when it isn't."""
    exe = claude_exe()
    if not exe:
        return False
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    try:
        out = subprocess.run([exe, "auth", "status"], stdin=subprocess.DEVNULL, capture_output=True, text=True,
                             encoding="utf-8", errors="replace", timeout=30, creationflags=flags).stdout
        return json.loads(out).get("loggedIn") is True
    except (OSError, ValueError, subprocess.SubprocessError):
        return False


def fallback_named(out):
    """Return (ids of communities still carrying the hub fallback name, total communities)."""
    from networkx.readwrite import json_graph
    from graphify.cluster import label_communities_by_hub

    raw = json.loads((out / "graph.json").read_text(encoding="utf-8"))
    G = json_graph.node_link_graph(raw, edges="links")
    communities = {}
    for nid, data in G.nodes(data=True):
        if data.get("community") is not None:
            communities.setdefault(int(data["community"]), []).append(nid)
    hub = label_communities_by_hub(G, communities)
    labels_file = out / ".graphify_labels.json"
    labels = {}
    if labels_file.exists():
        labels = {int(k): v for k, v in json.loads(labels_file.read_text(encoding="utf-8")).items()}
    unnamed = [cid for cid in communities if labels.get(cid) in (None, hub.get(cid), "Community " + str(cid))]
    return unnamed, len(communities)


def forget_labels(out, cids):
    """`graphify label --missing-only` takes a fallback name as a real one, so drop those and only they get named."""
    path = out / ".graphify_labels.json"
    if not path.exists():
        return
    labels = json.loads(path.read_text(encoding="utf-8"))
    for cid in cids:
        labels.pop(str(cid), None)
    path.write_text(json.dumps(labels, ensure_ascii=False), encoding="utf-8")
    Path(str(path) + ".sig").unlink(missing_ok=True)


def labels_hash(out):
    try:
        return hashlib.sha256((out / ".graphify_labels.json").read_bytes()).hexdigest()
    except OSError:
        return ""


def log(out, message):
    try:
        with open(out / ".haiku_naming.log", "a", encoding="utf-8") as f:
            f.write(datetime.now().strftime("%Y-%m-%d %H:%M ") + message + "\n")
    except OSError:
        pass


def acquire_lock(d):
    """One refresh per project at a time (/clear fires SessionEnd and SessionStart together).

    Returns an open fd holding an OS lock on the file, or None if another worker holds it. The OS drops
    the lock when this process exits or dies, so a long run never looks stale and a crashed one never
    blocks the next.
    """
    lock = Path(tempfile.gettempdir()) / ("graphify-refresh-" + hashlib.sha256(str(d).lower().encode()).hexdigest()[:16] + ".lock")
    try:
        fd = os.open(lock, os.O_CREAT | os.O_RDWR)
    except OSError:
        return None
    try:
        if os.name == "nt":
            import msvcrt
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return fd
    except OSError:
        os.close(fd)
        return None


def update_brain(d):
    """Add what's new in this project to the Obsidian vault, with Haiku.

    brainvault takes its own job lock, so this skips quietly during a long build and the next update catches up.
    """
    if d.parent != BRAINVAULT.parent or not (BRAINVAULT / "brain" / "cli.py").exists() or not claude_ready():
        return
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    try:
        subprocess.run([sys.executable, "-m", "brain", "update", d.name], cwd=BRAINVAULT, stdin=subprocess.DEVNULL,
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, creationflags=flags, timeout=3600, env=claude_env())
    except subprocess.TimeoutExpired:
        pass


def worker(d):
    exe = shutil.which("graphify")
    if not exe:
        return
    lock = acquire_lock(d)
    if lock is None:
        return
    try:
        refresh(d, exe)
        update_brain(d)
    finally:
        os.close(lock)  # releases the lock; the empty file stays for the next run


def refresh(d, exe):
    run_quiet([exe, "update", str(d)])
    out = d / "graphify-out"
    if not (out / "graph.json").exists():
        return

    unnamed, total = fallback_named(out)
    if not unnamed:
        return
    # Don't retry the exact same state Haiku already named what it could of (avoids a loop each session).
    marker = out / ".haiku_naming.sha256"
    if marker.exists() and marker.read_text(encoding="utf-8").strip() == labels_hash(out):
        return
    if not claude_ready():
        log(out, "skipped: the Claude CLI is not signed in (" + str(len(unnamed)) + " unnamed)")
        return

    forget_labels(out, unnamed)
    name_communities(exe, d, "--missing-only")
    left, total = fallback_named(out)
    if len(left) < len(unnamed):  # graphify exits 0 even when every call failed, and those should be retried
        marker.write_text(labels_hash(out), encoding="utf-8")
    log(out, "named " + str(total - len(left)) + "/" + str(total) + " communities with " + CLAUDE_MODEL)


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--worker":
        worker(Path(sys.argv[2]))
        return
    if len(sys.argv) == 3 and sys.argv[1] == "--label":  # the /graphify skill's --cluster-only
        if not claude_ready():
            sys.exit("The Claude CLI isn't signed in: run `claude auth login`. Community names are unchanged.")
        sys.exit(name_communities(shutil.which("graphify"), Path(sys.argv[2]).resolve()))
    if os.environ.get("GRAPHIFY_AUTOSTART") == "off":  # a `claude -p` that naming started: don't start another round
        return
    d = project_dir()
    if not d or not d.is_dir() or should_skip(d) or not shutil.which("graphify"):
        return
    spawn_hidden([sys.executable, os.path.abspath(__file__), "--worker", str(d)])


if __name__ == "__main__":
    main()
