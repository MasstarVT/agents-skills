# Special identifiers and text substitution

## How replacement works
- Each identifier is a literal, case-insensitive text replace of `"$" + name`. It is not a regex, and there is no word boundary: `$timer` contains `$time` and gets rewritten. Longer names are replaced first. If the text has no `$`, nothing happens.
- Identifiers are resolved in Run Widget Function parameter values, in widget Property values, and **across the whole widget document (HTML, CSS and JS) when it is sent to the page**. The send-time pass has no user and no arguments, so user-specific identifiers inside widget code resolve to nothing useful.
- Only a leading `$` is used: `$useravatar$` leaves a stray `$` on the end.
- A missing argument is left as literal text: `$arg2text` stays `$arg2text` when there is no second argument, while `$allargs` becomes `""`. Widgets should treat a value that is *only* an identifier (matches `^\$[a-z0-9_:]+$`) as missing.

## Common identifiers
- **The user who ran the command:**
  - `$userdisplayname` (the display name; use this to show the viewer's name)
  - `$username` (login name)
  - `$userid`, `$useravatar` (full profile image URL; works on Twitch without API keys), `$userurl`
  - `$userroles`, `$userprimaryrole`, `$usercolor`, `$usertitle`
  - `$useraccountage`, `$useraccountdate`, `$userhours`, `$usermins`, `$userinchat`, `$useralejopronouns`
- **The same set under other prefixes:** `$target…` (the user named in the arguments), `$streamer…`, `$bot…`, `$random…` (a random chatter) and `$argNuser…`. Examples: `$targetusername`, `$streamerdisplayname`, `$randomuserdisplayname`.
- **Arguments:** `$allargs` (everything after the trigger), `$argcount`, `$arg1text`, `$arg2text`, …, `$argNnumberdisplay`, `$argdelimited1text`, `$argdelimitedcount`.
- **Counters:** a counter named `X` gives `$X` and `$Xdisplay`. There is no generic `$count`. To count uses, create a counter and use `$<countername>`.
- **Date and time:** `$date`, `$datetime`, `$dateyear`, `$datemonth`, `$datemonthname`, `$dateday`, `$dayoftheweek`, `$dayoftheweekname`, `$time`, `$timehour`, `$timeminute`, `$timesecond`, `$timedigits`.
- **Stream:** `$streamviewercount`, `$streamfollowercount`, `$streamsubscribercount`, `$streamchattercount`, `$streamuptime`, `$streamcurrentscene`.
- **Misc:** `$linebreak`, `$randomnumber10` (1–10), `$randomnumber5:15`, `$donationamount`, `$donationmessage`, `$quoterandom`, `$quotetotal`, `$gamequeuetotal`.

## Brace tokens in widget code
- When a widget is sent, Mix It Up fills in the template, then does a plain, **case-sensitive** replace of `{Key}` across the whole document:
  - first the slots `{HTML}`, `{CSS}`, `{Javascript}` (and `{Head}`, `{AnimateCSS}`, `{WoahCSS}`, `{JQuery}`);
  - then the built-ins `{ID}` (widget GUID), `{Width}`, `{Height}` (`"Npx"`, or `"max-content"` when 0), `{XPosition}`, `{YPosition}`, `{PositionType}`, `{PositionTypeUnit}`, `{XTranslation}`, `{YTranslation}`, `{Layer}` and `{IsLivePreview}` (`"true"`/`"false"`);
  - then every Property key.
  Only those exact names are touched.
- `{LocalFile:\path}` is rewritten to a URL Mix It Up serves for that local file. It could load local images without hosting them, but it is untested.

## Writing code that survives substitution
- **No template literals.** `${Width}` becomes `$<value>`, and `${ID}` becomes `$<guid>`. Build strings with `+`. A plain `${x}` is safe, but the house rule is to avoid backticks entirely so nobody has to think about it.
- **No `$` + letters** in names: `$timer`, `$user`, `$date`, `$arg`, `$stream` and so on. Any `$word` could also collide with one of the streamer's counter names. `$(`, `$.` and regex `$` anchors (`/^…$/`) are fine.
- To use a token on purpose, quote it: `var IS_LIVE_PREVIEW = "{IsLivePreview}" === "true";`. If the token is missing (a local preview, or an undefined Property), the literal text remains, so treat any value containing `{` as unset and fall back to a default.
- To fill in text at runtime, use a plain placeholder word such as `NAME` and replace it in JS.
- In regexes, write `\p{gc=L}` rather than the brace-letter form, and check a whitelist with a negated character class rather than a `$` anchor if you want zero `$` characters.
- `scripts/miu.py lint` checks all of this.
