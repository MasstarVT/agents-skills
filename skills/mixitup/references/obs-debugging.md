# OBS setup, URLs and debugging

## URLs
- Mix It Up serves overlays from `http://localhost:8111/` by default. Turn the overlay service on under **Services → Overlay**. Endpoints are managed in **Settings → Overlays**, and each widget picks one in the dropdown at the top of its editor.
- **Default endpoint:** `http://localhost:8111/overlay`. All widgets on one endpoint share one page, so one OBS source shows (and moves) them all together.
- **Single Widget URL** (Display Option 1, copied with the widget's link icon): `http://localhost:8111/overlay/<widget GUID>`. Use it for a widget you want to move on its own in OBS.
- Port numbers and endpoint URLs have differed between versions, so always tell the user to **copy the URL Mix It Up shows** instead of building it.
- If Mix It Up runs as administrator, the server is reachable from the LAN. Anyone on the network can then read widget code, including any API key in it.

## OBS Browser Source
- Make the source the full canvas size (e.g. 1920×1080) and lay the widget out with CSS. Each widget iframe fills the page, and the body is transparent, so no chroma key is needed.
- Leave **Shutdown source when not visible** off. An unloaded page misses every call.
- **Refresh browser when scene becomes active** is a trade-off: it recovers a blank source, but drops any call that arrives during the reload. Leave it off unless the source keeps going blank.
- To show the widget in several scenes, add the **same** source with Add Existing or Paste (Reference). Every loaded copy of the URL acts on every call, so two copies, or a forgotten debug tab, means double reactions.
- Start Mix It Up before OBS. If OBS loaded the page while Mix It Up was down, right-click the source and choose Refresh.
- Tick **Control audio via OBS** to send widget sound through the OBS mixer.
- `localStorage` belongs to `localhost:8111` inside OBS's browser profile. It is shared by every widget on that server and survives recreating the widget. A desktop Chrome tab has separate storage.
- Older OBS builds (28–30) use Chromium 103, so avoid very new JS and CSS features.
- Images: a private GitHub repo can't serve files to OBS. Embed small images as base64 `data:` URIs, or host them publicly. `{LocalFile:...}` might also work but is untested.

## Widget editor quirks
- While the widget editor is open, its live preview **replaces** the real widget: calls and events go to the preview, and it reloads about 100 ms after each edit. Use `"{IsLivePreview}" === "true"` to skip saving state there. Only open the editor when offline.
- A disabled widget gets no iframe, so every call to it does nothing. Keep it switched on in the Overlay Widgets list.

## Debugging, in order
1. **Did the command run?** Check Command History in Mix It Up's main menu. If the command isn't listed, the problem is the trigger: wrong trigger, a role or cooldown requirement, or Twitch blocking the same message twice within 30 s.
2. **Do calls arrive?** Open the overlay URL in a normal Chrome tab, press F12 and trigger the command. Log every call: `console.log("[widget] Show", JSON.stringify(p))`. Errors from Run Widget Function appear in the **top** frame's console. Close the tab afterwards, because it is an extra live copy.
3. **What's happening inside OBS?** Launch OBS with `--remote-debugging-port=9222`. In Chrome, open `chrome://inspect`, choose Configure and add `localhost:9222`, then inspect the overlay. Switch the console context from "top" to the widget's iframe.
- `contentWindow[...] is not a function` has three causes:
  - the function name in the action doesn't match the JS exactly;
  - the function isn't on `window` (a top-level `let`/`const`);
  - the call arrived before the script ran.
- The command does nothing after import: re-open the command's Overlay action and pick the widget. The import gave the widget a new GUID.

## Local preview harness
- Make a `preview.html` that loads the same CSS and JS and has buttons that call the exported function the way Mix It Up does: one object with string values, e.g. `Show({User: "alice", Text: "hi"})`.
- Serve it with `python -m http.server`, because `localStorage` needs an `http://` origin.
- Expose a debug object (`window.WidgetDebug = {...}`) so you can poke the widget's state from the console.
