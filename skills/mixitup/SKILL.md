---
name: mixitup
description: Complete, verified reference for building Mix It Up (MixItUp / MIU, the Windows streaming bot) commands and overlays. Covers .miucommand and .miuoverlay import files, Custom Overlay Widgets (their HTML/CSS/Javascript tabs), Overlay actions using "Run Widget Function", special identifiers like $userdisplayname and $allargs, widget event hooks (ChatMessageReceived, Follow, Raid, Subscription, Donation…), OBS browser-source setup, and debugging. Use it whenever the user wants to create, fix, or explain a Mix It Up chat command, channel-point command, overlay, widget, or stream alert for Twitch, YouTube or Kick, even if they only say "make a !command" or "make an overlay" in a project that has .miu* files or a mixitup-widget folder. Don't fetch Mix It Up docs or source; this skill already holds them. Not for Streamer.bot, StreamElements, Streamlabs or SAMMI.
---

# Mix It Up commands and overlays

This skill is the reference: it was checked against Mix It Up v1.8.200 source (Oct 2026) and against several working widgets. **Don't go and read Mix It Up's docs or source.** Only look something up when this skill marks it *unverified* and the task depends on it. In that case the source is at `github.com/MixItUpBot/Desktop` (branch `release/public`); the old `SaviorXTanren/mixer-mixitup` repo is gone.

Paths below are relative to this skill's folder (its base directory is shown when the skill loads).

## Default design
For any interactive overlay ("!tarot shows a card", "a pet viewers feed", "a check-in card"), build:
1. a **Custom Overlay Widget**: three pasteable files `widget.html`, `widget.css`, `widget.js`, plus a generated `.miuoverlay`;
2. one **chat command per trigger**, whose single **Overlay action** uses **Run Widget Function** to call a top-level JS function, passing viewer data as parameters (e.g. `User = $userdisplayname`, `Text = $allargs`), plus a generated `.miucommand`.

The widget renders inside Mix It Up's own overlay page, which OBS shows as a Browser Source. Don't build a separate HTML file joined to Mix It Up by a websocket, webhook or postMessage bridge; that is an older, superseded approach. Use the **Chat Messages event** instead of commands only when the widget must see every chat message (see `references/widget-runtime.md`). Never use both for the same action.

## Workflow
1. **Start from the starter** in `assets/starter/` (`widget.html`, `widget.css`, `widget.js`). It already has:
   - the exported function wrapped in try/catch;
   - a defensive parameter reader;
   - stubs for all 16 event hooks;
   - a display queue;
   - `textContent`-only rendering.
   Rename `Show` and build the real UI.
2. **Follow the rules below** while writing the code.
3. **Build the import files** with the bundled script (Python 3, no dependencies):
   ```bash
   python <skill>/scripts/miu.py overlay --name "Tarot" --html widget.html --css widget.css --js widget.js \
       --out Tarot.miuoverlay --seed "<project>/tarot" --expect-functions DrawTarot [--events ChatMessages,Follows] [--property Key=Value]
   python <skill>/scripts/miu.py command --name "Tarot" --trigger tarot --function DrawTarot \
       --param 'User=$userdisplayname' --overlay Tarot.miuoverlay --cooldown 20 --out Tarot.miucommand \
       [--role moderator] [--cooldown-type perperson] [--trigger alias2]
   ```
   - `overlay` lints first and refuses to write the file if there are errors.
   - `--seed` keeps the IDs stable between rebuilds.
   - Put `$` values in single quotes (`'User=$userdisplayname'`). That works in both PowerShell and bash, while double quotes let the shell eat the `$`. The script warns if a value comes out empty.
   - `python <skill>/scripts/miu.py extract FILE [--out DIR]` summarises any export and dumps an overlay's code. Use it instead of reading the single-line JSON.
   - `python <skill>/scripts/miu.py lint ...` checks code on its own.
   - Repeat the `command` step for each trigger.
4. **Write the setup instructions for the user** (template below) into the project README, plus a short reply.
5. If the project has a single source file, add a small build script or `npm`/`make` target that regenerates the three paste files and the import files, so they never drift apart.

## Rules that prevent the usual breakages
**Exposing functions to Mix It Up**
- **Expose functions on `window`.** Use a top-level `function Name(p) {...}` or `window.Name = ...`. A top-level `let`/`const` is invisible to Run Widget Function.
- **One argument, and every value is a string.** Mix It Up calls `Name({ User: "alice", Text: "hi" })`. Read it defensively:
  - match keys case-insensitively;
  - accept a bare string or `undefined`;
  - treat a value that is *entirely* an unfilled identifier or token (e.g. `$arg1text` when there was no argument, or `{Key}`) as missing. Never reject free text just because it contains `$` or `{`, because `$allargs` is whatever the viewer typed.
- **Never throw out of an exported or hook function.** Wrap each body in try/catch. Errors land in the parent frame's console, and a throw also drops other packets in the same batch.
- **Stub every event hook** (`ChatMessageReceived`, `ChatMessageDeleted`, `ChatCleared`, `UserBanned`, `UserTimeout`, `Follow`, `Raid`, `Subscription`, `SubscriptionGifted`, `MassSubscriptionGifted`, `Donation`, `TwitchBits`, `YouTubeSuperChat`, `KickKicksGifted`, `VeloraCheered`, `VPZoneCheered`). Mix It Up calls them without checking they exist.
- **Don't name a function `name`** (`window.name` is built in). Use `setName`.

**Text Mix It Up rewrites in your code** (`references/special-identifiers.md`). Before the widget runs, Mix It Up rewrites `$`+identifier and exact `{Key}` text everywhere in HTML, CSS and JS, comments included:
- don't use template literals; build strings with `+`;
- don't use `$timer`/`$user…`/`$date`-style names;
- quote tokens you mean to use (`"{IsLivePreview}"`);
- no `</script` anywhere in the JS.

**Behaviour on stream**
- **Viewer text is untrusted.** Render names, `$allargs` and messages with `textContent`, never `innerHTML`. Clamp lengths.
- **Mix It Up queues nothing.** A call reaches only pages connected at that moment. Queue bursts inside the widget and show them one at a time. A **Standard** cooldown (shared by everyone) stops a backlog; **PerPerson** only limits each viewer.
- **Secrets in widget code are public** to anyone who can load the overlay URL. If a widget needs an API key, keep it in a clearly marked settings block, empty in the repo, and tell the user to use a dedicated, low-limit key.
- **Chat Messages event payloads**: `data.Message` is an array of `{Type:"Text"|"Emote", Content}` parts, not a string. Join the Text parts.

**Generated files**
- Keep `WidgetID` all zeros and `RunWidgetFunctionID` never all zeros. `miu.py` handles both.
- Only generate chat commands with an Overlay action (verified). For Event, Timer or Channel Points commands, or other action types (Chat, Wait, Counter, Conditional…), give UI steps, or ask the user to export an example so you can copy its exact shape. Never invent `$type` strings.

## Setup instructions to give the user
Adapt this; every step exists because someone got stuck there.
1. **Overlay:** in Mix It Up, open the menu, then Overlay Widgets → Import, and pick `X.miuoverlay`.
   - Check the Overlay Endpoint, save, then switch the widget **on** (imports arrive disabled).
   - Or create it by hand: Add Overlay Widget → Custom, then paste each file into its tab after Ctrl+A, because the boxes come pre-filled with an example.
2. **Command:**
   - Start Mix It Up **before** double-clicking `X.miucommand`.
   - Keep the file in a folder whose path is plain ASCII. An accented username path silently fails and also breaks every later import in that session.
   - Keep "Create New Command" and type Chat, then click OK.
   - Then **open the command's Overlay action and pick the widget**. Importing gave the widget a new ID, so the shipped link is stale, and the editor won't save until a widget is chosen.
   - Don't use "Import Actions" inside an open command editor. It drops the triggers and requirements.
3. **OBS:**
   - Add a Browser Source with the URL Mix It Up shows. That's the endpoint URL, by default `http://localhost:8111/overlay`, or the widget's Single Widget URL (its link icon) if it should move on its own.
   - Use the full canvas size.
   - Turn **Shutdown source when not visible** off.
   - Add the same source to other scenes by reference, never a second copy.
   - Start Mix It Up before OBS.
4. **Test:**
   - Type the command in chat.
   - If nothing happens, check Mix It Up's Command History first (did the command run?).
   - Then open the overlay URL in Chrome with F12 to see the call arrive, and close that tab afterwards.

## Reference files (read only what the task needs)
- `references/command-json.md`: the `.miucommand` structure, requirements (roles, cooldowns), Overlay action fields, the command, action, role and cooldown number values, and what is unverified.
- `references/overlay-json.md`: the `.miuoverlay` structure, event toggles, Properties, endpoint, position values.
- `references/widget-runtime.md`: the iframe template and helpers (`animateCSS`, `sendParentMessage`), exactly how calls arrive, event hook payloads (chat, subs, bits, donations), chat-event vs commands, the WebSocket protocol for external pages.
- `references/special-identifiers.md`: the identifier list (`$user…`, `$target…`, `$arg…`, counters, date, stream) and the exact substitution rules.
- `references/obs-debugging.md`: URLs, OBS Browser Source settings, editor live-preview quirks, the debugging order, OBS remote debugging, a local preview harness.
