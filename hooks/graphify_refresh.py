"""SessionStart/SessionEnd hook: build or refresh the project's graphify graph, then name its communities with Ollama.

`graphify update <dir>` re-extracts code with no LLM calls and creates graphify-out/ when missing.
Community names come only from the local Ollama model below. A community still carrying graphify's
fallback name (its most-connected node) gets named when Ollama is running; otherwise naming waits
for a later session. Everything runs in a background worker so ending a session never waits on it.
"""
import hashlib
import json
import os
import shutil
import subprocess
import sys
import tempfile
import urllib.request
from datetime import datetime
from pathlib import Path

OLLAMA_MODEL = "qwen3.5:9b"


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


def run_quiet(args):
    flags = subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0
    return subprocess.run(args, stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                          stderr=subprocess.DEVNULL, creationflags=flags).returncode


def ollama_url():
    url = os.environ.get("OLLAMA_BASE_URL") or os.environ.get("OLLAMA_HOST") or "http://localhost:11434"
    if "://" not in url:
        url = "http://" + url
    url = url.rstrip("/")
    if url.endswith("/v1"):
        url = url[:-3]
    return url


def ollama_ready():
    try:
        with urllib.request.urlopen(ollama_url() + "/api/tags", timeout=3) as r:
            return OLLAMA_MODEL in {m.get("name") for m in json.load(r).get("models", [])}
    except Exception:
        return False


def ollama_unload():
    """Free the model's VRAM/RAM now instead of after Ollama's keep-alive (5 minutes by default)."""
    body = json.dumps({"model": OLLAMA_MODEL, "keep_alive": 0}).encode()
    req = urllib.request.Request(ollama_url() + "/api/generate", data=body, headers={"Content-Type": "application/json"})
    try:
        urllib.request.urlopen(req, timeout=30).close()
    except Exception:
        pass


def fallback_named(out):
    """Return (communities still carrying the hub fallback name, total communities)."""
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
    return len(unnamed), len(communities)


def labels_hash(out):
    try:
        return hashlib.sha256((out / ".graphify_labels.json").read_bytes()).hexdigest()
    except OSError:
        return ""


def log(out, message):
    try:
        with open(out / ".ollama_naming.log", "a", encoding="utf-8") as f:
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


def worker(d):
    exe = shutil.which("graphify")
    if not exe:
        return
    lock = acquire_lock(d)
    if lock is None:
        return
    try:
        refresh(d, exe)
    finally:
        os.close(lock)  # releases the lock; the empty file stays for the next run


def refresh(d, exe):
    run_quiet([exe, "update", str(d)])
    out = d / "graphify-out"
    if not (out / "graph.json").exists():
        return

    unnamed, total = fallback_named(out)
    if unnamed == 0:
        return
    # Don't retry the exact same state Ollama already tried to name (avoids a loop each session).
    marker = out / ".ollama_naming.sha256"
    if marker.exists() and marker.read_text(encoding="utf-8").strip() == labels_hash(out):
        return
    if not ollama_ready():
        log(out, "skipped: Ollama not running or " + OLLAMA_MODEL + " not installed (" + str(unnamed) + " unnamed)")
        return

    run_quiet([exe, "label", str(d), "--backend=ollama", "--model=" + OLLAMA_MODEL])
    ollama_unload()
    marker.write_text(labels_hash(out), encoding="utf-8")
    left, total = fallback_named(out)
    log(out, "named " + str(total - left) + "/" + str(total) + " communities with " + OLLAMA_MODEL)


def main():
    if len(sys.argv) == 3 and sys.argv[1] == "--worker":
        worker(Path(sys.argv[2]))
        return
    d = project_dir()
    if not d or not d.is_dir() or should_skip(d) or not shutil.which("graphify"):
        return
    spawn_hidden([sys.executable, os.path.abspath(__file__), "--worker", str(d)])


if __name__ == "__main__":
    main()
