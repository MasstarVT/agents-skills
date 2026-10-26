#!/usr/bin/env python3
"""Build, inspect and lint Mix It Up import files (.miuoverlay / .miucommand).

Subcommands:
  extract  FILE [--out DIR]       Summarise a .miuoverlay/.miucommand; for an overlay, also
                                  write widget.html / widget.css / widget.js (LF) to DIR.
  overlay  --name --html --css --js --out [...]
                                  Build a Custom overlay widget (.miuoverlay). Lints first.
  command  --name --trigger --function --out [...]
                                  Build a chat command whose Overlay action calls
                                  Run Widget Function (.miucommand).
  lint     (--html/--css/--js FILES | FILE.miuoverlay) [--property K] [--expect-functions a,b]
                                  Check widget code for text Mix It Up rewrites when it sends it.

The JSON shapes come from real Mix It Up v1.8.200 exports (assets/*.template.json), so only
the fields listed here are changed. Only chat commands with a Run Widget Function action
are generated; other command/action types have not been verified from an export.
Exit codes: 0 ok, 1 lint errors / bad input.
"""
import argparse
import copy
import json
import re
import sys
import uuid
from pathlib import Path

HERE = Path(__file__).resolve().parent
ASSETS = HERE.parent / "assets"
EMPTY_GUID = "00000000-0000-0000-0000-000000000000"
# Non-zero on purpose: an all-zero RunWidgetFunctionID makes the Overlay action take a
# different branch that fails. The user re-picks the widget after import anyway.
PLACEHOLDER_WIDGET_ID = "00000000-0000-0000-0000-000000000001"

ROLES = {"user": 100, "subscriber": 600, "youtubemember": 601, "moderator": 800, "mod": 800, "streamer": 900}
COOLDOWNS = {"standard": 0, "perperson": 1, "group": 2, "perpersongroup": 3}

EVENT_TOGGLES = [
    "Chatters", "ChatMessages", "Follows", "Raids", "TwitchSubscriptions", "TwitchBits", "TwitchPowerUps",
    "YouTubeMemberships", "YouTubeSuperChats", "YouTubeJewels", "KickSubscriptions", "KickKicks",
    "VeloraSubscriptions", "VPZoneSubscriptions", "VeloraCheered", "VPZoneCheered", "Donations",
    "ChannelPoints", "Streamloots", "Patreon",
]
# Widget functions Mix It Up calls for each toggle (inferred from OverlayCustomV3Model).
TOGGLE_HOOKS = {
    "ChatMessages": ["ChatMessageReceived"],
    "Follows": ["Follow"],
    "Raids": ["Raid"],
    "TwitchSubscriptions": ["Subscription", "SubscriptionGifted", "MassSubscriptionGifted"],
    "TwitchBits": ["TwitchBits"],
    "Donations": ["Donation"],
    "YouTubeSuperChats": ["YouTubeSuperChat"],
    "KickKicks": ["KickKicksGifted"],
    "VeloraCheered": ["VeloraCheered"],
    "VPZoneCheered": ["VPZoneCheered"],
}
NO_HOOK_TOGGLES = {"ChannelPoints", "Streamloots", "Patreon", "Chatters", "TwitchPowerUps", "YouTubeJewels"}

# ---------------------------------------------------------------- lint rules
# Mix It Up replaces "$" + identifier (case-insensitive, plain text, no word boundary).
SPECIAL_ID = re.compile(
    r"\$(?:user|target|streamer|bot|random|arg|allargs|date|time|top|stream|donation|quote|"
    r"gamequeue|linebreak|dayoftheweek)[A-Za-z0-9_:]*", re.I)
ANY_DOLLAR_WORD = re.compile(r"\$[A-Za-z][A-Za-z0-9_]*")
# Mix It Up replaces "{Key}" exactly (case-sensitive) for these names and every Property key.
SLOT_TOKENS = {"HTML", "CSS", "Javascript", "Head", "AnimateCSS", "WoahCSS", "JQuery"}
VALUE_TOKENS = {"ID", "Width", "Height", "XPosition", "YPosition", "PositionType", "PositionTypeUnit",
                "XTranslation", "YTranslation", "Layer", "IsLivePreview"}
BRACE = re.compile(r"(\$?)(['\"]?)\{([A-Za-z_][A-Za-z0-9_]*)\}(['\"]?)")


def comment_mask(text, kind):
    """Per-character flags: True where the character sits inside a comment.
    Tracks strings so '//' inside a string isn't a comment; regex literals are not parsed."""
    mask = [False] * len(text)
    if kind == "html":
        for m in re.finditer(r"<!--.*?(?:-->|\Z)", text, re.S):
            mask[m.start():m.end()] = [True] * (m.end() - m.start())
        return mask
    i, n, quote = 0, len(text), None
    while i < n:
        ch = text[i]
        if quote:
            if ch == "\\":
                i += 2
                continue
            if ch == quote or (ch == "\n" and quote != "`"):
                quote = None
        elif text.startswith("/*", i):
            end = text.find("*/", i + 2)
            end = n if end < 0 else end + 2
            mask[i:end] = [True] * (end - i)
            i = end
            continue
        elif kind == "js" and text.startswith("//", i):
            end = text.find("\n", i)
            end = n if end < 0 else end
            mask[i:end] = [True] * (end - i)
            i = end
            continue
        elif ch in "'\"`":
            quote = ch
        i += 1
    return mask


def lint_text(label, text, kind, props=(), expect=()):
    """Return (errors, warnings) for one HTML/CSS/JS string."""
    errors, warnings = [], []
    text = text.replace("\r\n", "\n")
    mask = comment_mask(text, kind)
    tokens = SLOT_TOKENS | VALUE_TOKENS | set(props)

    def where(pos):
        return "%s:%d" % (label, text.count("\n", 0, pos) + 1)

    for m in SPECIAL_ID.finditer(text):
        if mask[m.start()]:
            warnings.append("%s %s in a comment will be replaced by Mix It Up (harmless unless the "
                            "value breaks the comment)" % (where(m.start()), m.group(0)))
        else:
            errors.append("%s %s is a Mix It Up special identifier and will be replaced"
                          % (where(m.start()), m.group(0)))
    for m in ANY_DOLLAR_WORD.finditer(text):
        if not SPECIAL_ID.match(text, m.start()) and not mask[m.start()]:
            warnings.append("%s %s would be replaced if the streamer has a counter named '%s'"
                            % (where(m.start()), m.group(0), m.group(0)[1:]))
    for m in BRACE.finditer(text):
        dollar, q1, key, q2 = m.groups()
        if key not in tokens:
            continue
        tok, at = "{%s}" % key, where(m.start())
        if key in SLOT_TOKENS:
            errors.append("%s %s is a template slot; Mix It Up injects a whole section there" % (at, tok))
        elif dollar:
            errors.append("%s ${%s} template literal: Mix It Up replaces %s before JS runs" % (at, key, tok))
        elif not (q1 and q2):
            warnings.append("%s %s is replaced with the widget's value at send time; quote it "
                            "(\"%s\") if that's intended" % (at, tok, tok))
    if kind == "js":
        if "</script" in text.lower():
            errors.append("%s contains '</script', which ends Mix It Up's inline <script> early" % label)
        if re.search(r"^function\s+name\s*\(|window\.name\s*=", text, re.M):
            errors.append("%s defines a function called 'name'; window.name is a built-in string. "
                          "Use another name (e.g. setName)" % label)
        for fn in expect:
            pat = (r"^function\s+%s\s*\(|window\.%s\s*=|^var\s+%s\s*=\s*(?:async\s+)?function"
                   % (re.escape(fn), re.escape(fn), re.escape(fn)))
            if not re.search(pat, text, re.M):
                errors.append("%s: function '%s' is not on window. Declare it as a top-level "
                              "'function %s(' or assign 'window.%s = ...' (top-level let/const "
                              "is invisible to Run Widget Function)" % (label, fn, fn, fn))
    return errors, warnings


def report(errors, warnings):
    for w in warnings:
        print("warning: " + w)
    for e in errors:
        print("ERROR:   " + e)
    if errors:
        print("%d error(s), %d warning(s)" % (len(errors), len(warnings)))
    elif warnings:
        print("lint ok with %d warning(s)" % len(warnings))
    else:
        print("lint ok")
    return 1 if errors else 0


# ---------------------------------------------------------------- io helpers
def read_text(path):
    return Path(path).read_text(encoding="utf-8-sig").replace("\r\n", "\n")


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def write_json(path, obj):
    # Exports are single-line compact UTF-8 JSON with no BOM and no trailing newline.
    Path(path).write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":")),
                          encoding="utf-8", newline="")
    print("wrote " + str(path))


def template(name):
    return copy.deepcopy(read_json(ASSETS / name))


def crlf(text):
    return text.replace("\r\n", "\n").replace("\n", "\r\n")


def make_id(explicit, seed, suffix):
    if explicit:
        return str(uuid.UUID(explicit))
    if seed:
        return str(uuid.uuid5(uuid.NAMESPACE_URL, seed + "/" + suffix))
    return str(uuid.uuid4())


def kv_pairs(items, what):
    out = []
    for item in items or []:
        if "=" not in item:
            sys.exit("%s '%s' must be KEY=VALUE" % (what, item))
        k, v = item.split("=", 1)
        out.append((k, v))
    return out


def csv(value):
    return [x.strip() for x in (value or "").split(",") if x.strip()]


# ---------------------------------------------------------------- subcommands
def cmd_lint(a):
    errors, warnings = [], []
    props, expect = list(a.property or []), csv(a.expect_functions)
    sources = []
    if a.file:
        ov = read_json(a.file)
        it = ov["Item"]
        props += [k for k in it.get("Properties", {}) if k != "$type"]
        sources = [("HTML", it.get("HTML") or "", "html"), ("CSS", it.get("CSS") or "", "css"),
                   ("Javascript", it.get("Javascript") or "", "js")]
        e, w = hook_warnings(it, it.get("Javascript") or "")
        errors += e; warnings += w
    for path, kind in ((a.html, "html"), (a.css, "css"), (a.js, "js")):
        if path:
            sources.append((Path(path).name, read_text(path), kind))
    if not sources:
        sys.exit("lint: give a .miuoverlay or at least one of --html/--css/--js")
    for label, text, kind in sources:
        e, w = lint_text(label, text, kind, props, expect if kind == "js" else ())
        errors += e; warnings += w
    return report(errors, warnings)


def hook_warnings(item, js):
    warnings = []
    for toggle, hooks in TOGGLE_HOOKS.items():
        if item.get(toggle):
            for h in hooks:
                if not re.search(r"^function\s+%s\s*\(|window\.%s\s*=" % (h, h), js, re.M):
                    warnings.append("event toggle %s is on but the JS has no top-level %s() "
                                    "(Mix It Up calls it without checking it exists)" % (toggle, h))
    for toggle in NO_HOOK_TOGGLES:
        if item.get(toggle):
            warnings.append("event toggle %s never reaches a Custom widget; use a command with "
                            "Run Widget Function instead" % toggle)
    return [], warnings


def cmd_overlay(a):
    html, css, js = read_text(a.html), read_text(a.css), read_text(a.js)
    props = kv_pairs(a.property, "--property")
    events = csv(a.events)
    for e in events:
        if e not in EVENT_TOGGLES:
            sys.exit("unknown event toggle '%s'; choose from: %s" % (e, ", ".join(EVENT_TOGGLES)))
    ov = template("overlay.template.json")
    it = ov["Item"]
    ov["Name"] = a.name
    it["Properties"] = dict([("$type", it["Properties"]["$type"])] + props)
    for e in events:
        it[e] = True
    it["OverlayEndpointID"] = str(uuid.UUID(a.endpoint_id)) if a.endpoint_id else EMPTY_GUID
    it["ID"] = make_id(a.id, a.seed, "widget")
    it["HTML"], it["CSS"], it["Javascript"] = crlf(html), crlf(css), crlf(js)
    ov["RefreshTime"] = a.refresh_time
    if not a.no_lint:
        errors, warnings = [], []
        for label, text, kind in ((Path(a.html).name, html, "html"), (Path(a.css).name, css, "css"),
                                  (Path(a.js).name, js, "js")):
            e, w = lint_text(label, text, kind, [k for k, _ in props], csv(a.expect_functions) if kind == "js" else ())
            errors += e; warnings += w
        warnings += hook_warnings(it, js)[1]
        if report(errors, warnings):
            print("not written; fix the errors or pass --no-lint")
            return 1
    write_json(a.out, ov)
    print("widget ID (Item.ID): " + it["ID"])
    return 0


def cmd_command(a):
    cmd = template("command.template.json")
    cmd["ID"] = make_id(a.id, a.seed, "command")
    cmd["Name"] = a.name
    cmd["Triggers"] = list(a.trigger)
    cmd["IncludeExclamation"] = not a.no_exclamation
    cmd["Wildcards"] = a.wildcards
    reqs = cmd["Requirements"]["Requirements"]
    role = reqs[0]
    if a.role:
        role["UserRole"] = ROLES[a.role.lower()] if a.role.lower() in ROLES else int(a.role)
    if a.cooldown is not None:
        reqs.insert(1, {"$type": "MixItUp.Base.Model.Requirements.CooldownRequirementModel, MixItUp.Base",
                        "Type": COOLDOWNS[a.cooldown_type], "IndividualAmount": a.cooldown, "GroupName": None})
    params = kv_pairs(a.param, "--param")
    for k, v in params:
        if not v.strip() or v.endswith("\\"):
            print("warning: --param %s has value %r; the shell probably expanded a $ (wrap the "
                  "argument in single quotes: '%s=$userdisplayname')" % (k, v, k))
    act = cmd["Actions"][0]
    if a.widget_id:
        widget_id = str(uuid.UUID(a.widget_id))
    elif a.overlay:
        ov_item = read_json(a.overlay)["Item"]
        widget_id = ov_item["ID"]
        fn = re.escape(a.function)
        if not re.search(r"^function\s+%s\s*\(|window\.%s\s*=|^var\s+%s\s*=\s*(?:async\s+)?function" % (fn, fn, fn),
                         (ov_item.get("Javascript") or "").replace("\r\n", "\n"), re.M):
            print("warning: %s's Javascript has no top-level function '%s' (names are case-sensitive)"
                  % (Path(a.overlay).name, a.function))
    else:
        widget_id = PLACEHOLDER_WIDGET_ID
        print("note: no --overlay/--widget-id; using placeholder %s (re-pick the widget after import)"
              % widget_id)
    if widget_id == EMPTY_GUID:
        sys.exit("RunWidgetFunctionID must not be all zeros")
    act["RunWidgetFunctionID"] = widget_id
    act["RunWidgetFunctionName"] = a.function
    act["RunWidgetFunctionParameters"] = dict(
        [("$type", act["RunWidgetFunctionParameters"]["$type"])] + params)
    act["ID"] = make_id(a.action_id, a.seed, "command/action")
    if a.function == "name":
        sys.exit("don't call the widget function 'name' (window.name is a built-in); use e.g. setName")
    write_json(a.out, cmd)
    return 0


def summarize_command(c):
    print("command  %s  (%s)" % (c.get("Name"), c.get("$type", "").split(",")[0].rsplit(".", 1)[-1]))
    print("  ID %s  triggers %s  IncludeExclamation=%s Wildcards=%s Enabled=%s"
          % (c.get("ID"), c.get("Triggers"), c.get("IncludeExclamation"), c.get("Wildcards"), c.get("IsEnabled")))
    for r in (c.get("Requirements") or {}).get("Requirements", []):
        t = r["$type"].split(",")[0].rsplit(".", 1)[-1]
        rest = {k: v for k, v in r.items() if k != "$type"}
        print("  req %s %s" % (t, json.dumps(rest, ensure_ascii=False)))
    for act in c.get("Actions", []):
        t = act["$type"].split(",")[0].rsplit(".", 1)[-1]
        print("  action %s (Type %s) %r" % (t, act.get("Type"), act.get("Name")))
        if act.get("RunWidgetFunctionName"):
            params = {k: v for k, v in act["RunWidgetFunctionParameters"].items() if k != "$type"}
            print("    RunWidgetFunction %s on widget %s params %s"
                  % (act["RunWidgetFunctionName"], act["RunWidgetFunctionID"], json.dumps(params, ensure_ascii=False)))


def cmd_extract(a):
    d = read_json(a.file)
    t = d.get("$type", "")
    if "Commands." in t:
        summarize_command(d)
        return 0
    if "OverlayWidgetV3Model" not in t:
        sys.exit("not a .miuoverlay or .miucommand: $type=%s" % t)
    it = d["Item"]
    props = {k: v for k, v in it.get("Properties", {}).items() if k != "$type"}
    on = [e for e in EVENT_TOGGLES if it.get(e)]
    print("widget   %s  (Item type %s)" % (d.get("Name"), it.get("Type")))
    print("  Item.ID %s  endpoint %s  DisplayOption %s  IsEnabled %s  RefreshTime %s"
          % (it.get("ID"), it.get("OverlayEndpointID"), it.get("DisplayOption"), d.get("IsEnabled"), d.get("RefreshTime")))
    print("  events on: %s" % (", ".join(on) or "none"))
    print("  properties: %s" % json.dumps(props, ensure_ascii=False))
    for key in ("HTML", "CSS", "Javascript"):
        print("  %s: %d chars" % (key, len(it.get(key) or "")))
    if a.out:
        out = Path(a.out)
        out.mkdir(parents=True, exist_ok=True)
        for key, fname in (("HTML", "widget.html"), ("CSS", "widget.css"), ("Javascript", "widget.js")):
            (out / fname).write_text((it.get(key) or "").replace("\r\n", "\n"), encoding="utf-8", newline="")
        print("  wrote widget.html, widget.css, widget.js to " + str(out))
    return 0


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = p.add_subparsers(dest="cmd", required=True)

    x = sub.add_parser("extract", help="summarise an import file; dump overlay code")
    x.add_argument("file")
    x.add_argument("--out", help="directory for widget.html/css/js")

    o = sub.add_parser("overlay", help="build a Custom widget .miuoverlay")
    o.add_argument("--name", required=True)
    o.add_argument("--html", required=True)
    o.add_argument("--css", required=True)
    o.add_argument("--js", required=True)
    o.add_argument("--out", required=True)
    o.add_argument("--id", help="widget GUID (default: random, or from --seed)")
    o.add_argument("--seed", help="stable IDs: uuid5 of SEED/widget")
    o.add_argument("--endpoint-id", help="OverlayEndpointID (default: all-zero = default endpoint)")
    o.add_argument("--events", help="comma list of event toggles, e.g. ChatMessages,Follows")
    o.add_argument("--property", action="append", help="KEY=VALUE widget property ({KEY} token)")
    o.add_argument("--refresh-time", type=int, default=0)
    o.add_argument("--expect-functions", help="comma list of functions commands call")
    o.add_argument("--no-lint", action="store_true")

    c = sub.add_parser("command", help="build a chat command calling Run Widget Function")
    c.add_argument("--name", required=True)
    c.add_argument("--trigger", required=True, action="append", help="trigger word without '!' (repeatable)")
    c.add_argument("--function", required=True, help="widget function name (case-sensitive)")
    c.add_argument("--param", action="append", help="KEY=VALUE, e.g. user=$userdisplayname")
    c.add_argument("--out", required=True)
    c.add_argument("--overlay", help=".miuoverlay whose Item.ID to target")
    c.add_argument("--widget-id", help="target widget GUID")
    c.add_argument("--id", help="command GUID")
    c.add_argument("--action-id", help="action GUID")
    c.add_argument("--seed", help="stable IDs: uuid5 of SEED/command and SEED/command/action")
    c.add_argument("--role", help="user|subscriber|youtubemember|moderator|streamer or a number")
    c.add_argument("--cooldown", type=int, help="cooldown seconds (adds a Cooldown requirement)")
    c.add_argument("--cooldown-type", choices=sorted(COOLDOWNS), default="standard")
    c.add_argument("--no-exclamation", action="store_true", help="trigger without '!'")
    c.add_argument("--wildcards", action="store_true", help="trigger may appear anywhere in a message")

    l = sub.add_parser("lint", help="check widget code for Mix It Up substitutions")
    l.add_argument("file", nargs="?", help=".miuoverlay to lint")
    l.add_argument("--html")
    l.add_argument("--css")
    l.add_argument("--js")
    l.add_argument("--property", action="append", help="property KEY defined on the widget")
    l.add_argument("--expect-functions", help="comma list of functions commands call")

    a = p.parse_args(argv)
    return {"extract": cmd_extract, "overlay": cmd_overlay, "command": cmd_command, "lint": cmd_lint}[a.cmd](a)


if __name__ == "__main__":
    sys.exit(main())
