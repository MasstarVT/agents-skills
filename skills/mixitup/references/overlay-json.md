# .miuoverlay JSON reference (Custom overlay widget)

Verified against three real v1.8.200 exports. `scripts/miu.py overlay` writes this file and `scripts/miu.py extract` reads it.

## Skeleton
```jsonc
{
  "$type": "MixItUp.Base.Model.Overlay.Widgets.OverlayWidgetV3Model, MixItUp.Base",
  "Name": "Tarot",                       // the name lives on the wrapper
  "Item": {
    "$type": "MixItUp.Base.Model.Overlay.OverlayCustomV3Model, MixItUp.Base",
    "Properties": {                      // Dictionary<string,string>; each key becomes a {Key} token
      "$type": "System.Collections.Generic.Dictionary`2[[System.String, System.Private.CoreLib],[System.String, System.Private.CoreLib]], System.Private.CoreLib"
    },
    // event toggles: the widget's Events tab
    "Chatters": false, "ChatMessages": false, "Follows": false, "Raids": false,
    "TwitchSubscriptions": false, "TwitchBits": false, "TwitchPowerUps": false,
    "YouTubeMemberships": false, "YouTubeSuperChats": false, "YouTubeJewels": false,
    "KickSubscriptions": false, "KickKicks": false, "VeloraSubscriptions": false,
    "VPZoneSubscriptions": false, "VeloraCheered": false, "VPZoneCheered": false,
    "Donations": false, "ChannelPoints": false, "Streamloots": false, "Patreon": false,
    // inherited text settings, unused by Custom
    "Text": null, "FontSize": 24, "FontName": "Arial", "FontColor": "Black",
    "Bold": false, "Italics": false, "Underline": false, "TextAlignment": 0, "ShadowColor": null,
    "Version": 0,
    "OverlayEndpointID": "00000000-0000-0000-0000-000000000000", // all-zero = default endpoint
    "Type": 999,                         // Custom
    "DisplayOption": 0,                  // 0 overlay endpoint, 1 Single Widget URL
    "Width": 0, "Height": 0,             // 0 -> {Width}/{Height} = "max-content"
    "PositionType": 0, "XPosition": 50, "YPosition": 50, "XMaximum": 0, "YMaximum": 0,
    "Layer": 0,                          // z-index of this widget's iframe on the page
    "OldCustomHTML": null,
    "ID": "<widget guid>",               // regenerated on import
    "HTML": "...", "CSS": "...", "Javascript": "..."   // CRLF line endings; note "Javascript"
  },
  "IsEnabled": false,                    // exports ship disabled; the user switches it on
  "RefreshTime": 0                       // >0: Mix It Up calls update(data) every N s (untested)
}
```

## Notes
- The wrapper has exactly five keys: `$type, Name, Item, IsEnabled, RefreshTime`. The code is stored in `Item.HTML`, `Item.CSS` and `Item.Javascript`.
- The code strings use CRLF. Exports also keep the key order shown above. `miu.py` handles both.
- `OverlayEndpointID` is specific to each machine. The all-zero ID is the default endpoint, which every install has. The widget editor shows an Overlay Endpoint dropdown, so the user can change it before saving.
- A new widget's Properties start with `TestProperty: "Hello World"`, left over from Mix It Up's example template, which also pre-fills the HTML/CSS/JS boxes. When pasting code by hand, use Ctrl+A to replace the template.
- In the UI, Properties are under the Details tab, then Properties, then Add (Name and Value). Each value goes through special-identifier replacement and is then substituted wherever `{Name}` appears in the code.
- The `ChannelPoints`, `Streamloots`, `Patreon`, `Chatters`, `TwitchPowerUps` and `YouTubeJewels` toggles are never delivered to a Custom widget. For channel points, use a Channel Points command whose Overlay action runs Run Widget Function.
- **OverlayItemV3Type:** Text 0, Image 1, Video 2, YouTube 3, HTML 4, Timer 5, TwitchClip 6, Sound 7, PersistentTimer 8, Label 9, StreamBoss 10, Goal 11, Chat 12, EndCredits 13, GameQueue 14, EventList 15, Leaderboard 16, Wheel 17, EmoteEffect 18, PersistentEmoteEffect 19, Poll 20, Custom 999.
- **PositionType:** Simple 0, Percentage 1, Pixel 2, Random 3. These only appear as the `{XPosition}`/`{PositionTypeUnit}`/… tokens. It hasn't been confirmed that Mix It Up positions a Custom widget's content for you, so lay the widget out with your own CSS.
