# Changes — SalahNest

## Unreleased — the calm home's sky moves between the prayers

- The sky behind the calm home no longer jumps between six fixed moods. It is blended continuously from the city's own times — Fajr, sunrise, Dhuhr, Maghrib and Isha — so the hero's colour matches the minute it is, not the block it is in. Stars fade in and out with the same curve.
- A sun and a moon walk the day on a faint dotted arc above the type: the sun from sunrise to Maghrib, the moon from Isha round to Fajr. They sit behind the text, never over it, and the arc is dropped when the system asks for reduced motion.
- No new setting. The calm home keeps its off-by-default switch and its three looks (Noir, Oasis, Plum); the disc and the blended sky follow whichever look is on.

## 1.17.1 (Android) / 1.11.1 (Windows): the calm home fits the phone screen

- The dot-matrix countdown under the next prayer now measures the space it has and shrinks to fit, instead of running past the edge of the card and having its last digits cut off on phones. It refits when the screen rotates or the home comes back into view.
- Prayer names under the prayer dayline no longer print on top of each other. Each name is measured and only the ones that would touch a neighbour are hidden, so الفجر/الظهر/العصر/العشاء stay readable on a phone; the next prayer keeps its gold dot either way.
- Fixes the two layout problems Malek saw on his phone in 1.17.0. Android version code 39; same application ID and release signing key. The Windows x64 installer remains unsigned.

## 1.17.0 (Android) / 1.11.0 (Windows): Calm home screen and Quran meanings in 20 languages

- Optional home screen, off by default: Settings > Appearance > "Calm home screen". A greeting, the next prayer with a dot-matrix countdown, a sky that moves with the day's prayers, a prayer dayline, and cards for the prayer tracker, Quran, Qibla, today's times and the past week. Three looks: Noir, Oasis, Plum. With the switch off, the app is exactly as before.
- Quran meanings in 20 languages. English is bundled; the other 19 (Urdu, Indonesian, Turkish, Persian, French, Spanish, German, Russian, Bengali, Hindi, Chinese, Malay, Tamil, Portuguese, Swahili, Thai, Japanese, Korean, Dutch) download once from Tanzil editions served by AlQuran Cloud and then work offline. Choose the language from the meaning block in the reader or from the Translation card in the mushaf view.
- Android version code 38; same application ID and release signing key. The Windows x64 installer remains unsigned.

## 1.16.2 (Android) / 1.10.2 (Windows): Mosque display

- TV mode counts down to both adhan and iqama. At the configured iqama time it goes completely black for the configured prayer length, then shows an Arabic post-prayer adhkar board before returning to the schedule.
- Each prayer accepts a fixed local iqama time or a delay after adhan. Set blackout and adhkar lengths in Display settings. These changes work offline and do not change prayer alerts; the Friday time is shown for reference only.
- Android version code 37; unchanged app ID and existing release signing key. The Windows x64 installer remains unsigned.

## 1.16.1 (Android) / 1.10.1 (Windows): Ramadan planner visibility

- The Ramadan planner now appears only during Ramadan. The everyday planner remains available year-round, and saved entries stay in place.
- Android version code 36; the same application ID and signing key. The Windows x64 installer remains unsigned.

## 1.16.0 (Android) / 1.10.0 (Windows) - Ramadan and daily planner

- Ramadan dashboard with a location-based iftar and Fajr countdown, fasting and Taraweeh check-ins, and prayer check-ins linked to the existing prayer record.
- Quran by juz with a bookmark, morning and evening adhkar, a tasbih counter, and an iftar-to-Fajr water log.
- Year-round tasks, habits, goals, sleep and hydration. The planner works offline and uses the existing backup system.
- Three planner themes and support for Arabic, English, Urdu, Turkish, Persian and Bangla in the planner.
- Android version code 35; same application ID and release signing key. The Windows x64 installer remains unsigned.

## 1.15.0 (Android) / 1.9.0 (Windows) - Redesigned SalahNest

- New phone navigation dock and desktop sidebar, with a redesigned Today screen and prayer check-in.
- Reorganized the prayer calendar, Qibla, Quran reader and recitation, Dhikr, activity, settings and downloads.
- The Android app keeps its package ID and release signing key (version code 34). The Windows x64 installer remains unsigned.

## 1.14.1 (Android) / 1.8.1 (Windows) — Settings labels say what each voice control really does

- Fix: in Settings → Adhan, the select that chooses the Quran reciter was labeled "المؤذن" / "Reciter"; it is now "قارئ القرآن" / "Quran Reciter".
- Fix: the select that chooses the muezzin voice for the prayer-time adhan was labeled "نمط الأذان" / "Adhan style"; it is now "صوت المؤذن" / "Muezzin Voice".
- Only the labels changed; saved choices keep working as before.
- Android `versionCode` is `33`, `versionName` `1.14.1`; desktop is `1.8.1`

## 1.13.0 (Android) / 1.8.0 (Windows) — In-app updates, releases are now "Latest"

- New: Settings has an "App updates" card. The app also checks quietly at start (at most every 6 hours) and offers "Update now" or "Later" when a newer release exists.
- Android: downloads the signed APK from the official GitHub release, checks its SHA-256 and package name, then opens the system installer. First time, Android asks to allow SalahNest to install updates. It installs over the old version because the signing key is the same.
- Windows: downloads the installer from the latest release, checks its SHA-256 against `SHA256SUMS-windows.txt`, opens it (Windows asks for permission) and closes the app so the installer can replace it.
- Releases are published as "Latest" instead of "Pre-release", so the apps and `releases/latest` can find them. Nothing is installed without a tap on "Update now".
- Android `versionCode` is `30`, `versionName` `1.13.0`; desktop is `1.8.0`

## 1.12.0 (Android) — Mushaf book: page-turn animation, spine, and a surahapp-style reading view

- New: turning a page folds a paper leaf over the spine with a moving shadow (spread on wide screens, single page on phones). Arrow keys and swipes use it too. It is skipped when the system asks for reduced motion.
- New: a center spine line with soft gutter shading between the two pages.
- New: pill tabs on the Read screen (Read / Tafsir / Translation), an icon row (listen, bookmark, share, recite, ayah tafsir, fullscreen) and previous/next surah links.
- New: the Tafsir tab shows the surah ayah by ayah with Al-Muyassar (downloaded once, then offline); the Translation tab shows the English translation.
- The old sticky header on the Read tab is gone (its back/fullscreen actions moved to the new rows).
- Android `versionCode` is `29`, `versionName` `1.12.0`; desktop stays `1.7.0`

## 1.11.3 (Android) — Mushaf spread keeps the right order, arrow keys flip pages

- Fix: with the Arabic interface the two-page spread was mirrored, so Al-Fatiha (page 1) sat on the left. Odd pages now always sit on the right and even pages on the left, in Arabic and English.
- Keyboard: Left arrow goes to the next page, Right arrow to the previous one (spread or single page). Ignored while typing in a field or while a dialog is open.
- Fix: the sticky header no longer covers the Listen / Recite / Tafsir buttons and the page box on the Read tab.
- Android `versionCode` is `28`, `versionName` `1.11.3`; desktop stays `1.7.0`

## 1.11.2 (Android) — The main Quran reading screen is the Mushaf book

- The Read tab itself now shows the printed-style Mushaf: a two-page spread on wide screens and a single page on phones, with juz and surah tabs, an ornamented frame for Al-Fatiha and Al-Baqarah, and round ayah markers. The old plain-text view stays as a fallback when a page is not downloaded yet.
- Listen, Recite (tasmee) and Tafsir buttons sit above the book and work on the page or the tapped ayah.
- Android `versionCode` is `27`, `versionName` `1.11.2`; desktop stays `1.7.0`

## 1.11.1 (Android) — Mushaf looks like a two-page book

- Mushaf reader now shows a two-page spread on wide screens (single page on phones): small juz/surah tabs above each page, an ornamented frame with a surah banner and oval for pages 1 and 2, and round ayah-number markers.
- Android `versionCode` is `26`, `versionName` `1.11.1`; desktop stays `1.7.0`

## 1.11.0 (Android) — Live Tarteel-style recitation, real Mushaf page look

- **Recite & check is live now.** The session follows the recitation word by
  word WHILE reciting: words light up green as they are heard, a wrong word
  turns red and the phone vibrates, hidden words (from-memory mode) appear
  only once recited, and a clean ayah advances by itself. Before: the app
  recorded the whole ayah first and coloured it afterwards, and on some
  phones the first step failed before the microphone was even asked for.
- **Same permission as Tarteel: the microphone, asked up front.** The mic
  prompt now fires the moment Start is tapped (before any download), with a
  clear allow/retry screen when it was refused.
- **New Android engine.** The app uses the phone's live speech recognizer
  (native ReciteASR bridge, Arabic, partial results) — no download, instant
  feedback. On the web/desktop, or if the native recognizer is unavailable,
  it falls back to Tarteel's open Quran Whisper model on-device, now
  transcribing short chunks as they are recorded instead of one long wait.
- **Mushaf pages look like a printed Mushaf.** Parchment page with a header
  like the Madani mushaf (surah name right, Arabic page number center,
  juz/hizb left), gold medallion ayah markers, lines filling the page.
- Android `versionCode` is `25`, `versionName` `1.11.0`; desktop stays `1.7.0`
  (the desktop file:// build still cannot load the WASM speech runtime).

## 1.9.0 (Android) / 1.7.0 (desktop) — Recite & check, tafsir, word meanings, Mushaf pages

All free, no accounts, no API keys. Everything below is new in this release.

- **Recite & check (تسميع).** Recite an ayah and the app checks it word by word, on the device. Speech recognition is Tarteel's open Quran Whisper model (`tarteel-ai/whisper-base-ar-quran`, Apache-2.0) running through transformers.js and onnxruntime-web. Audio never leaves the device. The model (about 140 MB) downloads once from Hugging Face, then works offline. Modes: follow, from memory (words hidden), next ayah. A "My mistakes" list keeps weak words for practice. The matcher is lenient on purpose: a word the model only half heard is grey ("not heard clearly"), not a mistake. On 6 reciters x 24 ayat of correct recitation, 1.7% of words were falsely flagged red at normal speed (4.8% in loud noise); long ayat are the weak spot. It does not judge tajweed or madd length.
- **Tafsir.** Tap an ayah, then Tafsir: Al-Tafsir Al-Muyassar, one 3 MB download, then offline.
- **Word by word.** Tap an ayah, then Word by word: meanings and transliteration per word (Quran.com data, English), cached per surah for offline use.
- **Mushaf pages.** A "Mushaf page" button in the reader opens the 604-page Madani layout, 15 lines per page, with tafsir, word meanings and recite on any ayah. Pages are cached after first view.
- **Iqama reminder on Android.** The iqama notification (N minutes after the adhan) now works on Android too; the notification cap rose from 150 to 215.
- Android permissions added: `RECORD_AUDIO`, `MODIFY_AUDIO_SETTINGS`. The CSP now allows `wasm-unsafe-eval`, `blob:` scripts and the Hugging Face, Quran.com and AlQuran Cloud hosts for the downloads above.
- Not tested on a real Android phone or the Windows desktop app (file:// loading of the WASM runtime). The web app in Chrome is the verified path.
- Android `versionCode` is `23`, `versionName` `1.9.0`; desktop is `1.7.0`.

## 1.8.0 — Android: home-screen widget, background and offline audio, Continue reading

Four feature PRs landed on Android (versionCode 22):

- **Home-screen widget** — a next-prayer card on the Android home screen,
  updated by exact alarms and re-armed after reboot, fed from the same
  engine-computed times as the app.
- **Background audio** — Quran and radio playback now keep playing with the
  screen off or another app in front, through a mediaPlayback foreground
  service; the WebView stays alive during playback.
- **Offline surahs** — reciter surahs can be downloaded inside the app and
  played back with no internet (native download bridge + local playback).
- **Continue reading** — the Quran reader remembers the reading position and
  surfaces a Continue reading card with a reading streak on the home page.
- On first GPS/city fix the app now picks the calculation method common to
  the detected country; changing the method manually marks it as user-chosen.

Android `versionCode` is `22`, `versionName` `1.8.0`; desktop stays 1.6.8.

## 1.7.0 — Android: reliable adhan at the exact prayer time

The adhan no longer depends on a notification channel sound. On Android 14+,
new installs are denied exact alarms by default, so channel-based adhan could
arrive late or silently — the reported "no sound at prayer time".

- The adhan now fires from an exact `AlarmManager` alarm into a mediaPlayback
  foreground service (`AdhanService`) that plays the chosen reciter's recording
  in full through MediaPlayer on the alarm stream, with a wake lock — the same
  architecture standalone prayer apps use. It sounds with the app closed, the
  screen off, or the device idle.
- New `AdhanAlarm` native bridge: the shared JS scheduler passes the same
  engine-computed instants down as exact alarms (14-day horizon, per-prayer
  reciter and volume honored). If the native layer is absent or fails, the
  app falls back to the previous notification-channel adhan.
- Alarms persist and are re-armed after reboot or app update
  (`AdhanBootReceiver`); times that passed while the phone was off stay silent.
- The adhan alert is a full-screen notification with a Stop action (degrades
  to a normal heads-up if full-screen intent is not granted).
- New permissions: `USE_EXACT_ALARM` (granted at install on Android 13+;
  prayer times are the app's core alarm function),
  `FOREGROUND_SERVICE` + `FOREGROUND_SERVICE_MEDIA_PLAYBACK`,
  `USE_FULL_SCREEN_INTENT`. Notification permission is still requested in-app
  from the azan switch.
- Android `versionCode` is `18`, `versionName` `1.7.0`; desktop stays 1.6.8.

## 1.6.8 — KFGQPC Hafs Quran typography and refreshed installers

- The Quran reader now requests the documented KFGQPC Hafs (Uthmanic Hafs) font from Quran Foundation when Read mode opens. It uses a no-store request and an in-memory font face only; no QF font or new Quran dataset is bundled. Quran Foundation is credited in the reader and Settings.
- If the font is unavailable or the app is offline, the reader retains the licensed installed Amiri Quran / Noto Naskh Arabic fallback. Existing Tanzil Quran text, Saheeh International translation, search, bookmarks, playback, and offline reader data are unchanged.
- Desktop and Android source versions are `1.6.8`; Android `versionCode` is `16`, with package `com.malek.prayertimes` and the existing signing setup preserved.
- The Pages/PWA build uses this release’s Quran typography and v1.6.8 download links; GitHub Pages serves the static build from the separate `gh-pages` branch.


## 1.6.3 — Hand-crafted redesign: palette, type, motion

A full visual-design and motion pass over the same shell, same features, same
stack — no new framework, no rewrite. The app should feel like a calm companion,
not a marketing site: motion is breathing, not performing.

### Design system
- Refined palette as per-theme CSS variables: deep green `#146b47` primary,
  warm paper background, muted gold accent — matched dark variants.
- Sora (variable Latin: headings, tabular numerals) + Cairo (UI Arabic),
  self-hosted; the mushaf text keeps Amiri/Noto Naskh untouched.
- 8-point-star lattice drawn inline-SVG into the body background (~5% contrast,
  no fetch); hairline borders and an 8px rhythm.
- Motion language: `150/300/600ms` + two shared easing curves, once in CSS and
  JS, reused everywhere. Transform/opacity only; `prefers-reduced-motion`
  trades movement for short opacity/colour fades.
- Emoji icons replaced by one inline stroke-SVG icon set.

### Signature moments
- Next-prayer countdown digits roll per-cell (odometer face); thin progress
  arc between prev/next prayer; skeleton shimmer replaces `--:--`/`—`.
- Prayer list staggered entrance + breathing highlight on the live prayer.
- Record chips cycle Not recorded → Completed → Missed with a spring pop and
  colour morph.
- Sun & night arc with a smooth day marker; compass needle on an rAF spring
  solver with aligned overshoot + facing-Kaaba pulse.
- Dhikr: tap-centered ripple, number pop, ring fill, milestone burst, haptics.
- Tab transitions via the View Transitions API, sliding sidebar indicator,
  springy bottom-nav active state on mobile.
- Theme switches crossfade; theme builder shows live swatches.
- Stats bars grow from the baseline; numbers count up once.
- Adhan overlay: slow dignified fade-in with a soft pulsing ring.

### Infrastructure
- Web app published on Freebuff Sites (Cloudflare Workers static assets) via
  `sites-worker.js` + `sites.wrangler.json`; the Android-only local adhan audio
  is intentionally not part of the web payload (the browser streams it).
- City lookup gained a Nominatim fallback: AlAdhan's `addressInfo` now answers
  404 to plain city names (verified 2026-10-22); both resolvers supply only
  coordinates — the local engine still computes all timings.

## Earlier — Download page, Quran Radio, hash routes, sitemap

Everything ships inside the existing single-page shell. No new dependencies, no
backend, no extra build step: the same HTML/CSS/JS goes to Electron, Android
(Capacitor) and the GitHub Pages web build.

### 1. Download — its own page, reached from the sidebar

The three destinations used to sit in a bar under the Stats page, which meant
the one thing a first-time visitor wants was two clicks and a scroll away. They
now have a page (`#page-downloads`) with a filled **Download** row in the
sidebar (and a tile in the mobile More sheet).

| Item | Action | Destination |
| --- | --- | --- |
| Android app | Download for Android (primary) | `releases/download/v1.5.0/Prayer-Times-1.5.0-android.apk` |
| Source code | View on GitHub (secondary) | `github.com/MalekMahmouda/salahnest` |
| All versions | View all releases (secondary) | `github.com/MalekMahmouda/salahnest/releases` |

- **Verified, not invented.** The APK is a real asset of the published `v1.5.0`
  release: 51,986,418 bytes (49.6 MB), `minSdkVersion 24` (Android 7.0+).
- Version, size, "Latest:" chip and APK `href` come from one object
  (`PT_RELEASE` in `js/extras.js`), so a release bump is a one-line edit and no
  row can drift onto a file that does not exist.
- Two help cards answer the questions the list raises: how the Android install
  actually goes, and that the web app needs no download at all.
- Every button opens in a new tab with `rel="noopener noreferrer"`, has a text
  label beside its icon, and is ≥44 px tall.
- The old `#downloads` anchor still works and now lands on this page.

### 2. Quran Radio — the two stations the visitor named

- **Saudi Quran Radio** — TuneIn `s37232`, whose stream TuneIn resolves to
  `stream.radiojar.com/0tpy1h0kxtzuv`.
- **Egyptian Quran Radio** — `surahquran.com/Radio-Quran-Cairo.html`, which
  embeds `stream.radiojar.com/8s5u5tpdtwzuv`.

Both upstreams are Radiojar, and Radiojar answers every request with
`302 → http://nXX.radiojar.com/...?rj-tok=…` (5-minute token). Measured on the
live HTTPS site, Chromium refuses that downgrade —
*"Media load rejected by URL safety check"* — and the `https://` edge hosts just
redirect to another `http://` node, so there is no way to walk the loop.

Each station therefore carries an ordered `urls` ladder: an HTTPS relay that
carries the same feed first, the canonical Radiojar URL second (the desktop build
loads from `file://`, where no mixed-content rule applies). Verified 2026-10-19 —
HTTP 200, `audio/mpeg`, no redirect, no expiring token; the Cairo relay
self-identifies as `Holy Quran Radio Cairo` in its ICY headers.

- Its own `<audio id="radioAudio">`: a station can never interrupt the adhan, and
  stopping a station can never stop a prayer alert.
- Starting any other audio (adhan, pre-prayer beep, a surah) stops the radio.
- One station at a time; the button becomes a stop button while it plays
  (`aria-pressed`), and the play glyph becomes an equaliser.
- Status line (`role="status"`, `aria-live="polite"`) says *Connecting…* while a
  stream is being fetched, *Now playing: …* when it is, and an honest failure
  message only when the last rung is spent.
- Autoplay blocks are not treated as dead streams: the browser refusing
  `play()` keeps the source, clears the failure state and says *tap again*,
  instead of stepping the ladder onto the always-blocked feed.
- Media Session metadata is published, so lock-screen/OS media keys work.

### 3. Hash routes (`#/prayers`, `#/quran`, `#/downloads`, …)

Navigation is a class swap, so a shared link used to mean nothing. `js/extras.js`
keeps the URL in sync and re-opens it on boot and on `hashchange`:

| Link | Opens |
| --- | --- |
| `…/prayer-times/#/prayers` | Prayers (mobile home on phones) |
| `…/#/calendar`, `#/qibla`, `#/quran`, `#/names`, `#/dhikr`, `#/stats`, `#/downloads`, `#/settings` | that page |
| `…/#downloads` | the Download page (legacy form) |

`history.replaceState` only — no history spam, no reload. Writes are held off
for the first ~900 ms after `load`, because `applyMMode()` re-enters `prayers`
while settling the viewport and that call used to overwrite a deep link the
visitor had just opened; the first pointer press ends the hold, so a real click
is never swallowed. `mhome` normalises to `#/prayers`.

### 4. UI/UX + accessibility pass

Derived from the Claude Skills for UI/UX engineers article
(snyk.io/articles/top-claude-skills-ui-ux-engineers) — the Vercel Web Interface
Guidelines / Anthropic frontend-design ideas it describes. Those skills are
Claude-Code plugins and cannot be installed into this environment, so their rules
were applied directly to these surfaces:

- **Hierarchy.** One filled primary action per list (the APK); everything else is
  a secondary button. The sidebar's Download row is the only filled nav item, so
  it reads as an action rather than another destination.
- **Focus.** `#downloads` moves focus to the page heading (`tabindex="-1"`,
  `preventScroll`) — a page switch alone leaves focus on `<body>`, so keyboard and
  screen-reader users got no signal that the view changed. The rail gets a white
  focus ring, since `--primary` can sit too close to the sidebar's own colour.
- **Press feedback on touch.** `:active` compression on nav rows and tinted
  `-webkit-tap-highlight-color` on the new tappable rows; hover lift limited to
  `@media (hover:hover)` so it never sticks on a phone.
- **Consistency.** Settings-step rhythm (72 px rows, 14 px radius, ≥44 px
  targets), theme tokens for every colour, so all eight themes stay AA.
- **Bidi.** Arabic says "أندرويد 7.0 أو أحدث" instead of "7.0+", which drops its
  `+` at the far left of the run; the version line no longer forces `dir="ltr"`.
- **i18n fix found on the way:** the mobile More sheet kept English labels in
  Arabic because `applyLang()` only repainted `.t` (sidebar) and never `.mst`
  (sheet tile).
- **Keyboard shortcuts** now follow the visible sidebar order — `Ctrl/⌘+7` is
  Stats (it opened Settings before), and `+8` opens Download.

### 5. Sitemap

The sitemap is a single URL, because there is a single URL: the app's "pages" are
hash fragments, which crawlers do not treat as separate addresses. The previous
list also carried `data/`, `fonts/*.txt`, `robots.txt` and the manifest — assets
that add no discovery value and spend crawl budget. `scripts/build-web.js` still
generates it on every build, so a redeploy cannot shrink it back.

### Translations

Every new string exists in both dictionaries (`js/data.js`): `dl.*` and `radio.*`
in `en` and `ar`, applied by `applyExtrasLang()` from `applyLang()`.

### Files

- `prayer-times.html` — Download page + sidebar row + More-sheet tile, radio bar,
  radio `<audio>`, `js/extras.js`, CSP `media-src` (+ `https://stream.radiojar.com`).
- `styles/app.css` — download page/rows/help cards, `.nav-dl` CTA, radio styles,
  responsive steps (list stays a list, stacks under 560 px; help cards 2 → 1
  column; stations stack under 760 px), focus + press states.
- `js/extras.js` — radio player with the URL ladder, downloads i18n, hash router.
- `js/data.js` — `download` icon, `dl`/`radio` strings, `nav.downloads`.
- `js/app.js` — `nav.downloads` in the i18n map (+ `.mst` repaint), shortcut order.
- `scripts/build-web.js` — sitemap content.

### Verification

- `npm test` — 74/74 scheduler + 284/284 contract checks green.
- `npm run web` — clean build; `sitemap.xml` / `robots.txt` written.
- Chromium against the built site: both stations play on the HTTPS relay
  (`paused: false`, `readyState: 3–4`, status "Now playing: …"), switching keeps
  one station at a time, the blocked-autoplay path keeps the right source;
  `#/downloads` survives a reload; legacy `#downloads` still opens the page;
  nav clicks write `#/quran` etc.; English/Arabic and 1400/390 px layouts with
  zero horizontal overflow; keyboard focus lands on the heading.

### 6. Last text-glyph sweep (final audit pass)

The icon audit that closed this release still left six text glyphs behind, in
places the first sweep did not reach. They are now the same inline stroke SVGs
as the rest of the chrome (`play`, `pause`, `plus`, `info`, `starFill` added to
`ICONS` in `js/data.js`):

- Quran player: `▶`/`⏸` on the big play button and `▶ Listen` in the mushaf
  reader (both swap live with playback state).
- Quran Radio: custom-station `<option>` keeps a text `★` by design — native
  `<option>` cannot render SVG.
- Dhikr: `＋`/`★`/`☆` on the count and favourite buttons.
- Stats: `ⓘ` on the streak tooltips.
- Settings: `▶` on Test Adhan, `＋` on Save current as location.

Sizing rules added for svg inside `.icon-btn`, `.btn` and `.msh-play`; the
dynamic swaps repaint via `paintIcons` on every state change.

### Manual step when releasing

Bump `PT_RELEASE` (`version`, `apk`, `mb`) in `js/extras.js` and the static
fallback text in `prayer-times.html`, then rebuild. Nothing fetches a release at
runtime, so nothing breaks offline — and nothing can silently point at a file
that was never uploaded.
