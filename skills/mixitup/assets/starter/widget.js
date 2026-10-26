// Mix It Up Custom Overlay Widget starter (Javascript tab).
// A command's Overlay action ("Run Widget Function") calls a top-level function here by name,
// passing ONE object whose values are all strings, e.g. Show({ User: "alice", Text: "hi" }).
// Mix It Up rewrites "$" + identifier names and "{Key}" tokens in this code before it runs,
// so build strings with + (no template literals) and run scripts/miu.py lint before shipping.

// ============================== SETTINGS ==============================
var WIDGET_SETTINGS = {
  holdMs: 6000, // how long each item stays on screen
  maxQueue: 10, // items waiting beyond this are dropped
};
// ======================================================================

// "true" only inside the widget editor's live preview; skip saving state there.
var IS_LIVE_PREVIEW = "{IsLivePreview}" === "true";

// ---------- Called by Mix It Up (Run Widget Function name: Show) ----------
function Show(parameters) {
  try {
    Widget.enqueue({
      user: Widget.param(parameters, ["user", "username", "displayname", "name"], "Someone"),
      text: Widget.param(parameters, ["text", "message", "question", "args"], ""),
    });
  } catch (e) {
    // An uncaught error here would make Mix It Up skip other packets in the same batch.
    console.error("[widget] Show failed", e);
  }
}

// ---------- Event hooks ----------
// Mix It Up calls these on the widget without checking they exist, so keep a stub for each,
// even when its event toggle is off. Fill in the ones whose toggles you turn on.
function ChatMessageReceived(data) {}
function ChatMessageDeleted(data) {}
function ChatCleared(data) {}
function UserBanned(data) {}
function UserTimeout(data) {}
function Follow(data) {}
function Raid(data) {}
function Subscription(data) {}
function SubscriptionGifted(data) {}
function MassSubscriptionGifted(data) {}
function Donation(data) {}
function TwitchBits(data) {}
function YouTubeSuperChat(data) {}
function KickKicksGifted(data) {}
function VeloraCheered(data) {}
function VPZoneCheered(data) {}

var Widget = (function () {
  "use strict";

  var S = WIDGET_SETTINGS;
  var queue = [];
  var busy = false;

  // Reads a parameter defensively: accepts undefined, a bare string, or an object; matches keys
  // case-insensitively; uses the only key if there is just one; treats a value that is entirely
  // an unreplaced special identifier (e.g. arg1text with no argument) or property token as missing.
  var UNFILLED = /^(?:\x24[a-z0-9_:]+|\{[a-z_][a-z0-9_]*\})$/i;
  function param(p, keys, fallback) {
    var value;
    if (typeof p === "string") {
      value = p;
    } else if (p && typeof p === "object") {
      var own = Object.keys(p);
      for (var i = 0; i < keys.length && value === undefined; i++) {
        for (var j = 0; j < own.length; j++) {
          if (own[j].toLowerCase() === keys[i]) { value = p[own[j]]; break; }
        }
      }
      if (value === undefined && own.length === 1) value = p[own[0]];
    }
    value = value == null ? "" : String(value).trim();
    if (!value || UNFILLED.test(value)) return fallback;
    return value;
  }

  function enqueue(item) {
    if (queue.length >= S.maxQueue) {
      console.warn("[widget] queue full, dropped", item);
      return;
    }
    queue.push(item);
    if (!busy) next();
  }

  function next() {
    var item = queue.shift();
    if (!item) { busy = false; return; }
    busy = true;
    try {
      render(item);
    } catch (e) {
      console.error("[widget] render failed", e);
    }
    setTimeout(function () {
      hide();
      setTimeout(next, 400); // let the exit transition finish
    }, S.holdMs);
  }

  function render(item) {
    // Viewer text is untrusted: always textContent, never innerHTML.
    document.getElementById("w-user").textContent = item.user;
    document.getElementById("w-text").textContent = item.text;
    document.getElementById("w-card").classList.add("is-shown");
  }

  function hide() {
    document.getElementById("w-card").classList.remove("is-shown");
  }

  return { enqueue: enqueue, param: param };
})();
