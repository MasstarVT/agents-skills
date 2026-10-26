# Custom widget runtime

How Mix It Up turns a widget's HTML/CSS/JS into a page and how calls reach your code. This comes from the v1.8.200 source and was confirmed in working widgets unless a point is marked untested.

## Contents
- Page and iframe structure
- How Run Widget Function reaches your code
- Event hooks and payloads
- Chat-event path vs commands
- RefreshTime / update (untested)
- WebSocket protocol (external pages)

## Page and iframe structure
- An overlay URL serves one page. That page opens a WebSocket to Mix It Up and renders **each widget as its own iframe** (`srcdoc`, `sandbox="allow-scripts allow-same-origin"`, `allow="autoplay; fullscreen"`), positioned absolute at 100% × 100% with no border, with z-index = `Layer`.
- The iframe document is built from Mix It Up's template, in this order:
  - head: `{JQuery}` (a jQuery 3.6.0 script tag, only if enabled), `{Head}`, then `<style>` blocks for animate.css and Woah.css, then `<style>{CSS}</style>`;
  - body: inline style `background-color: transparent; overflow: hidden; position: absolute; width/height: 100%; margin: 0`, containing `{HTML}`;
  - then a single classic (non-module) `<script>` that defines the helpers below and then inlines `{Javascript}`.
- Helpers available to your JS:
  - `sendParentMessage(obj)` posts JSON to the parent page;
  - `animateCSS(element, animation, prefix = 'animate__')` returns a Promise;
  - `performAnimation(framework, name, element)`, where framework is `"animate.css"` or `"Woah.css"`.
  The animate.css and Woah.css classes are already loaded.
- There is no WebSocket and no Mix It Up API inside the iframe. The parent page owns the socket.
- Because the JS is a classic script, top-level `function X(){}` and `var X` become `window.X`. **Top-level `let`/`const`/`class` do not**, and Mix It Up can't call them. To expose a function, declare `function X(` at the top level or assign `window.X = …`.
- A literal `</script` anywhere in the JS, even inside a string or comment, ends the inline script early.

## How Run Widget Function reaches your code
1. On the server, Mix It Up sends `{"Type":"Function","Data":{"ID":"<widget guid>","FunctionName":"X","Parameters":{...}}}`.
2. The page runs `iframe.contentWindow[FunctionName](Parameters)`, with **no existence check**.
- The function receives **one object** keyed by the parameter names as typed in the action, with every value a string. It is called with `{}` when there are no parameters. Arguments are never positional.
- A missing or misspelt function throws `contentWindow[...] is not a function`. That error is logged in the **parent (top) frame's console**, not the widget's.
- Packets can arrive batched, and one try/catch wraps the whole batch. If your function throws, the rest of the batch is skipped, which can include another widget's Add and leave that widget invisible until a reload. So wrap every exported function body in try/catch.
- Calls made before the widget's iframe exists are dropped. Calls made before its script has run throw. Mix It Up never queues or retries: a call only reaches pages connected at that moment.

## Event hooks and payloads
Turn these on in the widget's **Events** tab. Mix It Up then calls these top-level functions, with PascalCase payload keys:

| Toggle | Function(s) called | Payload |
|---|---|---|
| Chat Messages | `ChatMessageReceived(data)` | see the chat section below |
| (always?) | `ChatMessageDeleted({MessageID})`, `ChatCleared({})`, `UserBanned({User})`, `UserTimeout({User})` | |
| Follows | `Follow({User})` | |
| Raids | `Raid({User, Amount})` | |
| Twitch Subscriptions (covers subs, resubs, gifts and bombs on every platform) | `Subscription({User, Tier, Months, Gifter})`, `SubscriptionGifted({User, Tier, Months, Gifter})` (User = recipient), `MassSubscriptionGifted({Users, Tier, Amount, Gifter})` | Tier and Months are strings |
| Twitch Bits | `TwitchBits({User, Amount, Message})` | |
| Donations | `Donation({User, Donation})` | the donor's name is `Donation.username` (lowercase) |
| YouTube Super Chats | `YouTubeSuperChat({User, Amount, AmountDisplay, Message})` | |
| Kick Kicks | `KickKicksGifted({User, Amount, Message})` | |
| Velora / VPZone Cheered | `VeloraCheered(...)`, `VPZoneCheered(...)` | `{User, Amount, Message}` |

- Define a no-op stub for **every** function in this table, even when its toggle is off. Mix It Up calls hooks without checking they exist, and which toggle gates the "(always?)" row hasn't been confirmed. `assets/starter/widget.js` already has all 16.
- Chat payload:
  - `data.Message` is an **array of parts**, one per word: `{Type:"Text", Content}` or `{Type:"Emote", Content:<image url>, Name, Provider}`. It is not a string. Join the `Content` of the Text parts to get the text.
  - Other fields: `User` (`ID`, `Username`, `DisplayName`, `Roles` as an array of role numbers, `Color`, `Platform`), `MessageID` and `Platform` (YouTube = 3).
- Subs:
  - Mix It Up normally suppresses the individual `SubscriptionGifted` events after a mass gift, but de-duplicate anyway.
  - On a YouTube gift bomb, `Gifter` is null and `Users` repeats the gifter.
- Channel points never reach a Custom widget as an event. Use a Channel Points command with a Run Widget Function action.

## Chat-event path vs commands
There are two ways to drive a widget from chat. **Pick one per action, never both**, or each command fires twice.
- **Commands + Run Widget Function** (the default choice). Mix It Up's cooldowns, roles, currency costs and usage stats all apply. You need one command per trigger.
- **Chat Messages event.** No commands are needed: the widget parses every message itself. That bypasses every Mix It Up setting, so the widget must implement its own cooldowns, role checks and ignore list. It also receives whispers and the bot's or streamer's own messages, and it fires before Mix It Up's command queue.

## RefreshTime / update (untested)
With `RefreshTime > 0`, once the widget sends `sendParentMessage({Type:"WidgetLoaded", ID:"{ID}"})`, Mix It Up calls the widget's `update(data)` every RefreshTime seconds. `data` holds the generation properties: ID, Width, …, plus your Properties. This has only been read in the source, not tested.

## WebSocket protocol (external pages)
For an external page that reads Mix It Up directly, as Twitch Chat Overlay does:
- The URL is `ws://localhost:8111/ws/<endpoint-or-widget guid>/`. Frames hold `{"Type","Data"}` packets, either single or in an array.
- On open, send `{"Type":"ConnectionStart","Data":""}`. The server replies with an `Add` (`{ID, HTML, Layer}`) for each enabled widget.
- The server sends `Add`, `Remove`, `Clear`, `Function`, `ResponsiveVoice`, `Test` and `Debug`. Answer `Test` with `{"Type":"Test","Data":""}`.
- The built-in Chat widget is driven by `Function` packets named `add`, `remove` and `clear`, in lowercase.
- Prefer a Custom widget plus Run Widget Function. A separate HTML file with a postMessage, WebSocket or webhook bridge is an older, superseded design.
