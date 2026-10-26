"""Keep CLAUDE.md small. PreToolUse on Write/Edit/MultiEdit: blocks edits that push a
CLAUDE.md past the limits or add @file imports (which load whole files every turn).
Run with `--check` (SessionStart) to warn only when an existing CLAUDE.md is over budget."""
import json, os, re, sys

MAX_BYTES = 4000
MAX_LINES = 60
IMPORT = re.compile(r"^\s*@\S+", re.M)

def problems(text):
    out = []
    b, l = len(text.encode()), text.count("\n") + 1
    if b > MAX_BYTES: out.append(f"{b} bytes (max {MAX_BYTES})")
    if l > MAX_LINES: out.append(f"{l} lines (max {MAX_LINES})")
    if IMPORT.search(text): out.append("contains @file import (loads whole file every turn; use a skill or on-demand read instead)")
    return out

def is_claude_md(p):
    return os.path.basename(p or "").lower() == "claude.md"

def read(p):
    try: return open(p, encoding="utf-8").read()
    except OSError: return ""

if "--check" in sys.argv:
    cands = [os.path.expanduser("~/.claude/CLAUDE.md"), os.path.join(os.getcwd(), "CLAUDE.md"),
             os.path.join(os.getcwd(), ".claude", "CLAUDE.md")]
    msgs = [f"{p}: {', '.join(pr)}" for p in cands if os.path.isfile(p) and (pr := problems(read(p)))]
    if msgs: print("CLAUDE.md over budget, trim it: " + "; ".join(msgs))
    sys.exit(0)

try: d = json.load(sys.stdin)
except Exception: sys.exit(0)
ti = d.get("tool_input") or {}
path = ti.get("file_path") or ""
if not is_claude_md(path): sys.exit(0)

if "content" in ti:
    new = ti["content"]
else:
    new = read(path)
    for e in ti.get("edits") or [ti]:
        o, n = e.get("old_string"), e.get("new_string", "")
        if o is None: continue
        new = new.replace(o, n) if e.get("replace_all") else new.replace(o, n, 1)

pr = problems(new)
if pr and not (problems(read(path)) and len(new) <= len(read(path))):  # allow edits that shrink an already-big file
    print(f"BLOCKED: {path} would be {'; '.join(pr)}. Keep CLAUDE.md to essentials; move detail to a skill.", file=sys.stderr)
    sys.exit(2)
