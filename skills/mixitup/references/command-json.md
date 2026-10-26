# .miucommand JSON reference

Verified against real Mix It Up v1.8.200 exports and the source (`MixItUpBot/Desktop`, branch `release/public`). `scripts/miu.py command` writes this for you, so read this file when you need to understand or hand-edit an export.

## Contents
- File format
- Chat command skeleton (Run Widget Function)
- Requirements
- Overlay action branches
- Enums
- Not verified

## File format
- Single-line, compact UTF-8 JSON with no BOM (`json.dumps(obj, ensure_ascii=False, separators=(",", ":"))`). It holds Newtonsoft `$type`-tagged .NET models, and `$type` is always the first key of every object.
- Read exports with `utf-8-sig` in case an editor has added a BOM.

## Chat command skeleton (Run Widget Function)
```jsonc
{
  "$type": "MixItUp.Base.Model.Commands.ChatCommandModel, MixItUp.Base",
  "IncludeExclamation": true,   // trigger "tarot" matches "!tarot"
  "Wildcards": false,           // true = trigger may appear anywhere in a message
  "ID": "<guid>",
  "Name": "Tarot",
  "Type": 1,                    // CommandTypeEnum.Chat
  "IsEnabled": true, "Unlocked": false, "IsEmbedded": false, "GroupName": null,
  "Triggers": ["tarot"],        // no "!"
  "Requirements": {
    "$type": "MixItUp.Base.Model.Requirements.RequirementsSetModel, MixItUp.Base",
    "Requirements": [
      { "$type": "MixItUp.Base.Model.Requirements.RoleRequirementModel, MixItUp.Base",
        "StreamingPlatform": 99999, "UserRole": 100, "UserRoleList": [], "SubscriberTier": 1,
        "YouTubeMembershipLevelID": null, "PatreonBenefitID": "" },
      // optional, sits right after Role:
      { "$type": "MixItUp.Base.Model.Requirements.CooldownRequirementModel, MixItUp.Base",
        "Type": 1, "IndividualAmount": 20, "GroupName": null },
      { "$type": "MixItUp.Base.Model.Requirements.ArgumentsRequirementModel, MixItUp.Base",
        "Items": [], "AssignToSpecialIdentifiers": false },
      { "$type": "MixItUp.Base.Model.Requirements.ThresholdRequirementModel, MixItUp.Base",
        "Amount": 0, "TimeSpan": 0, "RunForEachUser": false },
      { "$type": "MixItUp.Base.Model.Requirements.SettingsRequirementModel, MixItUp.Base",
        "DeleteChatMessageWhenRun": false, "DontDeleteChatMessageWhenRun": false, "ShowOnChatContextMenu": false }
    ]
  },
  "Actions": [{
    "$type": "MixItUp.Base.Model.Actions.OverlayActionModel, MixItUp.Base",
    "OverlayName": null, "OverlayItem": null, "OverlayItemV3": null, "Duration": null,
    "EntranceAnimation": null, "ExitAnimation": null, "CustomAnimations": [],
    "WidgetID": "00000000-0000-0000-0000-000000000000", "ShowWidget": false,
    "StreamBossID": "0000…", "StreamBossDamageAmount": null, "StreamBossForceDamage": false,
    "GoalID": "0000…", "GoalAmount": null,
    "PersistentTimerID": "0000…", "TimeAmount": null, "PauseUnpausePersistentTimer": null,
    "EndCreditsID": "0000…", "EndCreditsSectionID": "0000…", "EndCreditsItemText": null,
    "EventListID": "0000…", "EventListDetails": null,
    "WheelID": "0000…",
    "RunWidgetFunctionID": "<target widget GUID = Item.ID in its .miuoverlay>",
    "RunWidgetFunctionName": "DrawTarot",          // exact, case-sensitive
    "RunWidgetFunctionParameters": {
      "$type": "System.Collections.Generic.Dictionary`2[[System.String, System.Private.CoreLib],[System.Object, System.Private.CoreLib]], System.Private.CoreLib",
      "User": "$userdisplayname"
    },
    "ID": "<guid>", "Name": "Overlay (Images & Videos)", "Type": 5, "Enabled": true
  }]
}
```
(`"0000…"` is shorthand for the all-zero GUID; real files spell it out.)

## Requirements
- `Requirements` is an object wrapping the list, not a bare array. The export order is Role, (Cooldown), Arguments, Threshold, Settings.
- `StreamingPlatform: 99999` means all platforms.
- `UserRole` is a minimum: "this role or higher". The exception is when Mix It Up's **Explicit User Role Requirements** setting is on; then only that exact role passes, so the streamer and editors fail a Moderator requirement unless they are listed too.
- Cooldown `IndividualAmount` is in seconds.
  - **Standard (0)** is one shared cooldown for everyone. Use it for widgets that animate one item at a time, because it stops a backlog building up.
  - **PerPerson (1)** limits each viewer separately.

## Overlay action branches
`OverlayActionModel` checks its GUID fields in this order and runs the first non-empty one: `WidgetID` (show/hide a widget via `ShowWidget`), `StreamBossID`, `GoalID`, `PersistentTimerID`, `EndCreditsID`, `EventListID`, `WheelID`, `RunWidgetFunctionID`, then a generic `OverlayItemV3`. Two consequences:
- **For Run Widget Function, every other ID must be all zeros.** In particular, `WidgetID` must be all zeros, or the action becomes a show/hide.
- **`RunWidgetFunctionID` must never be all zeros.** With zeros the action falls through to the `OverlayItemV3` branch and fails. Use the widget's `Item.ID`, or the placeholder `00000000-0000-0000-0000-000000000001`.
- If no widget has that ID, the action silently does nothing. Importing a widget gives it a new ID, so an imported command must always be re-pointed in its Overlay action.
- Parameter values go through `ToString()` and special-identifier replacement, so the widget always receives strings.

## Enums
- **CommandTypeEnum:** Custom 0, Chat 1, Event 2, Timer 3, ActionGroup 4, Game 5, TwitchChannelPoints 7, PreMade 8, StreamlootsCard 9, Webhook 10, TwitchBits 12, CrowdControlEffect 13, KickChannelPoints 14, KickKicks 15, TwitchCustomPowerUp 16, VeloraChannelPoints 17, VPZoneChannelPoints 18, UserOnlyChat 1000.
- **UserRoleEnum** (taken from working projects): User 100, Subscriber 600, YouTubeMember 601, Moderator 800, Streamer 900. Banned 0 is legacy and never assigned.
- **CooldownTypeEnum:** Standard 0, PerPerson 1, Group 2, PerPersonGroup 3.
- **ActionTypeEnum:** Custom 0, Chat 1, Consumables 2, ExternalProgram 3, Input 4, Overlay 5, Sound 6, Wait 7, Counter 8, GameQueue 9, TextToSpeech 10, WebRequest 11, SpecialIdentifier 12, File 13, Discord 14, Conditional 17, StreamingSoftware 18, Streamlabs 19, Command 20, Serial 21, Moderation 22, IFTTT 24, Twitch 25, PixelChat 26, VTubeStudio 27, Voicemod 28, YouTube 29, PolyPop 31, SAMMI 32, TITS 34, MusicPlayer 35, LumiaStream 36, Random 37, Script 38, Group 39, Repeat 40, VTSPog 41, MtionStudio 42, MeldStudio 43, Kick 44, Velora 45, VPZone 46, Veadotube 47, PlatformMessage 48, UserLookup 49, VConnect 50, RahiTuber 51.

## Not verified
These have never been checked against an export, so don't generate them from guesses:
- Event, Timer and Channel Points commands. The `$type`s are probably `EventCommandModel`, `TimerCommandModel` and `TwitchChannelPointsCommandModel` under `MixItUp.Base.Model.Commands`, but their extra fields (event type, reward, interval) are unknown.
- Every action other than Overlay (Chat, Wait, Counter, Conditional, SpecialIdentifier, Command, …). Their `$type` pattern is `MixItUp.Base.Model.Actions.<Name>ActionModel, MixItUp.Base`, but their fields are unknown.

Instead, give the user click-by-click UI steps. Or ask them to build one in Mix It Up, export it (the command's Export button), and share the file so you can copy its shape.
