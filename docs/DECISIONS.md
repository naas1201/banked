# Decisions

Design choices and the trade-offs behind them. If you disagree with one, this is the place
to see what was weighed before changing the code.

## Product shape
- **Minutes are the canonical record.** Distance is a nullable column, never inferred. The pace
  estimate (`medianPace`, needs 3 measured runs) exists only behind the "Estimated km" toggle,
  defaults to off, is labelled `≈`, and is never added into measured km.
- **Scheduled days are Monday to Friday, fixed.** Weekends are free days: never counted as missed,
  never break a streak, and a weekend run still counts in totals, personal bests and badges. The
  week ring and the weekly goal sum the five scheduled weekdays only.
- **Rain check** = a per-weekday excuse that keeps the streak without counting as a run. Allowed on
  any weekday up to and including today (retroactive), refused on Sat/Sun and refused beyond the
  current calendar date in the app's fixed time zone (`Asia/Manila`). That bound is enforced in the
  Worker, not only hidden in the UI: `cleanRain(raw, today)` rejects a later date,
  `cleanSyncRequest` threads it through, and `index.ts` derives today with
  `dateInZone(now, "Asia/Manila")`. Travelling west only moves a local date behind that bound, so
  a legitimate "today" is never refused. A rain check does not inflate the weekly goal, which
  counts minutes.
- **Streak** counts consecutive *kept* scheduled days (run or rain check). Today is open: an empty
  today neither breaks nor extends the streak until a run or rain check is logged.
- **Perfect week** = five Mon-Fri days kept, awarded once the Friday has arrived.
- **Seasons** = a calendar year with 150 runs, dated on the crossing run, one medallion per year,
  never expires (a run deleted later stops counting toward the season). This is the multi-year
  shelf; career families tier up across years.
- **Place = country + city**, id = `p_` + FNV-1a of `country|city` lowercased, so two devices can
  never create the same place twice. The last place used is the default for the next run. Places
  with zero runs can be removed; places with runs are append-only history.
- **"I just ran" opens today's run for editing when one exists** rather than silently creating a
  duplicate. The sheet header shows the day, the button reads "Save changes".
- **Date arrows change which day the sheet edits**: pointing at a day with a run loads that run,
  pointing at an empty day logs there while keeping the typed minutes/km/place.
- No time-of-day analytics, no GPS, no notifications, no cron, no social: runs happen at random
  hours and extras were deliberately left out.

## Stack
- **Vanilla TypeScript + CSS, esbuild, no framework.** The whole UI is a handful of view modules of
  DOM helpers and one render function; a framework would add bytes and churn for nothing. The
  bundle is about 93 kB of JS and 54 kB of CSS at round 4 (round 1 was 55 / 30, round 2 was
  71 / 40, round 3 was 86 / 54) with zero runtime dependencies; the build prints the exact sizes
  on every run.
- **Cloudflare Worker + static assets** (`run_worker_first: ["/api/*"]`) serving the shell and the
  API from one origin. No Pages, no D1, no KV, no R2.
- **Turso via `@libsql/client/web`**, the maintained libSQL client, talking to `/v2/pipeline`.
  Chosen for portable plain SQLite tables and a free tier that fits one owner: 1 database, 4 small
  tables; lock-in is libSQL wire only. Cost: free tier.
- **Local-first cache in `localStorage`** keyed `banked.state.v1` (one JSON blob). Rationale: single
  user, under a few thousand runs (well under 1 MB), synchronous writes, and the server is the
  durable copy. IndexedDB would cost an async wrapper and transaction code for no benefit for the
  run-state blob at this size; it is used only for the tiny auth-key mirror. Trade-off recorded:
  browsers can evict localStorage under storage pressure; the data is on Turso and one "Export
  JSON" button exists.
- **Auth: one long bearer key the owner pastes once.** Server stores only `APP_TOKEN_HASH`
  (SHA-256 hex) as a Worker secret and compares in constant time. No signup, no cookies, no
  sessions, no CORS headers (cross-origin reads are refused by the browser). Failed attempts are
  throttled per IP inside the isolate; a successful auth clears that address's failure count, and
  the map is capped at about 5000 entries. Changing the key = `wrangler secret put APP_TOKEN_HASH`
  with the new SHA-256, then the settings sheet shows "Key rejected. Enter the new key." and the
  "Enter new key" button swaps the key on the phone while keeping the local runs and any queued
  changes (only the double-confirmed "Erase local data" wipes them).
- **Sync: push-dirty / pull-since with per-table cursors and last-write-wins per row.** No
  pagination: a push carries at most 5000 runs / 2000 places / 2000 rain checks / 500 settings and at
  most 8000 rows across the four tables; a pull returns every row newer than the cursor in one
  response. For one owner that is a few thousand rows; a cursor loop would be dead code at this
  size, so the contract does not claim one. `updatedAt` is the client's `Date.now()`; a newer local
  row is never overwritten by an older incoming one, and soft-delete tombstones (`deleted = 1`)
  propagate deletions. Known limit: single-device clocks (two devices with skewed clocks could
  resolve a conflict to the older write). Deliberate: the app assumes one phone.
- **Service worker**: network-first for the shell (`/`, `app.js`, `styles.css`) so a deploy is live
  on the next launch, cache fallback when offline; cache-first + background refresh for icons and
  manifest; `/api/*` never touched. Version is the build hash, old caches are deleted on activate.
- **Layout is Mon-Fri only** in the calendar grid; weekend runs appear as a "Weekend extras" line.
- **Dark mode** follows `prefers-color-scheme` with the same tokens; no in-app theme switch.
- **Icons drawn programmatically** (`scripts/make-icons.py`, PIL): paper tile, orange 288° arc,
  ink centre dot, 70 % mark, 54 % maskable, RGB without alpha, root `apple-touch-icon.png` copy.
- **No em dash anywhere in UI copy**; no webfonts (SF Pro native stack renders offline).

## Security
- Every route that reads or writes data requires `Authorization: Bearer <access key>`; unknown `/api`
  paths answer 404 and wrong verbs 405 before any auth check, and `/api/health` answers GET and HEAD
  without a key. A missing or malformed `APP_TOKEN_HASH` fails closed; missing bearer, wrong scheme,
  short token, or a key equal to the stored hash all answer 401 (covered by the integration test),
  and 30 failures from one address within five minutes answer 429 for that address; the owner's own
  key is still accepted while locked out (an attacker cannot present it) and clears the count.
- `cleanSyncRequest` validates every field (id charset and length, real calendar dates, weekday-only
  rain checks, integer minutes 1..1440, km null or 0..200 rounded to 2dp, note/reason/name length
  caps, control characters rejected, setting key pattern, timestamps bounded to year 2100, bounded
  array sizes, bounded cursors, body cap 2 MB). Unknown fields are dropped, not stored.
- SQL is parameterized only (`@libsql/client` args); no string-built SQL. The schema repeats the
  checks also live in `0001_init.sql` for the bounds the schema can express: a date digit glob,
  minutes 1..1440, km 0..200 and deleted 0/1, so a validator bug on those fields is still refused by
  the database. Id charset, name/note lengths, the real-calendar-date check and the rain-check
  weekday rule exist in the validator only.
- The Worker gets a database-scoped Turso token; the Turso platform token is never placed in the
  repo or the Worker.
- `robots.txt` disallows all; the head sets `noindex, nofollow`.

## Durability and a bad mobile signal
- **The app key never expires.** The Worker stores only its SHA-256, so there is no server-side
  session or expiry to renew. The phone keeps the key in `localStorage` and mirrors it into
  IndexedDB (`banked` / `kv` / `app-key`); `recoverAuthKey()` restores it on boot if localStorage
  was cleared, and `navigator.storage.persist()` is requested on unlock and on every boot with a
  key, so the browser stops evicting the origin. Settings states it plainly: "Key never expires".
- **A request cannot hang forever.** `withDeadline` in api.ts keeps one abort timer armed until
  the response body has been consumed (headers and body share the 12s deadline), so a stalled body
  cannot leave the sync engine stuck in flight. `checkKey` cancels the body it does not need.
- **Retries while changes wait.** 2s, 4s, 8s, 16s, 32s, then every 60s (`backoffMs`), scheduled
  only while the app is visible or when an `online` / `visibilitychange` trigger fires; a pull
  with nothing queued stops after five tries. Retries are scheduled only while the page is visible
  (an `online` event, a `visibilitychange` resume or the next change restarts them). A permanent
  refusal (any 4xx except 401, 408 and 429) is not retried at all and reads as `rejected`; the next
  change, tap of "Sync now" or app resume triggers a fresh attempt.
  Retries are safe because every row is an idempotent upsert keyed by id/date with last-write-wins
  on `updated_at`.
- **Erase wins over an in-flight sync.** `eraseLocal` bumps the sync engine's epoch first
  (`SyncEngine.reset()`), so a response that lands afterwards is dropped instead of being written
  back, then awaits `clearAuthKeyAndVault()` (IndexedDB mirror deleted first, then the localStorage
  key) and only renders afterwards, so the unlock form is what the screen shows. Vault connections
  are closed after every operation.
- **The user is told where the data is.** Home carries a save state line: saving with the pending
  count, saved with an age, saved on this phone while offline (syncs when signal returns), saved on
  this phone but not synced yet after a failed exchange, or key rejected. The save toast shows an
  animated check.

## Motion
- One spring curve (`cubic-bezier(.34,1.56,.64,1)`) for button release at 0.3s, snap press at
  0.07s; chips pop when selected; the active tab icon pops; the ring glows for a second after a
  save; the hero number counts up and a `+N min` chip flies from the dock into the ring; a new
  medal scales in. Everything collapses to nothing under `prefers-reduced-motion`.

## Deferred (not built, on purpose)
- Swipe-between-tabs, push reminders, weekly digest email, CSV import of old watches.
- Multi-device conflict resolution beyond LWW.

## UX round 2 (2026-12-22, Q-approved ideas 1-7)
- **Quick bank on the today card.** When a scheduled weekday has no run or rain check and a place
  exists, the card offers `Bank N min` next to `Other time or distance` and `Rain check`. N and the
  place come from `quickBankPreview()`: stored `last_minutes`/`last_place_id`, falling back to the
  most recent run when those settings are missing (fresh device) and to 35 min + first place when
  there are no runs at all; with no place the button is hidden and the sheet still asks for one.
  Banking shows the usual ring animation, the badge check, and an Undo toast for 5 s that
  soft-deletes the created run. `quickBank` writes km null and note empty.
- **Smooth save/delete.** `draftSave` and `draftDelete` now run `closeOverlayAnimated` before
  rerendering, so the sheet slides down instead of vanishing; delete keeps Undo (5 s) and restore
  shows `Run restored`. Toasts with an action draw a countdown bar (`.toast-progress`) and set
  `actionToastUntil`; `announceBadges` waits for that window to close so a badge toast can never
  replace an Undo button.
- **Notes on runs.** The `note` column always existed and synced; it now has a UI. Cap is
  `LIMITS.noteLen = 60` (server and client), field `maxlength=60` with a live `n/60` counter that
  turns accent at the cap; control characters are stripped and the text trimmed client-side before
  save. A patch without a note keeps the stored note. The note shows on the today card and under
  the place in Recent.
- **Badge detail sheet.** Opened from a shelf medallion, a family card or the season card. Hero:
  172 px progress ring (percent within the current tier, or count/150 for a season), big medallion
  with a shine sweep and a tier chip, sparks when earned. Below: tier name, blurb, earned date,
  Now / Next tier stats, bar, and the full tier ladder (earned date, next with remaining, locked
  with a lock icon). Wording uses "tier" consistently. All entrance animations (coin pop, shine,
  spark flight, staggered rows) collapse under `prefers-reduced-motion`; close via X, backdrop,
  drag or the close action. No data change.
- **Swipe.** One delegated pointer listener on `#app`: touch/pen only (mouse ignored), ignored
  while an overlay is open or on inputs/calendar arrows/tab bar; horizontal after a 10 px move
  with |dx| > 1.2|dy|, commit at 56 px with |dx| > 1.3|dy| and under 900 ms. The view follows the
  finger (0.32 factor, clamped 64 px) and springs back on cancel. On a view it moves tabs
  (Bank / Log / Badges); inside `.cal-card` on Log it changes month, clamped to the current month.
  Committed swipes add a short slide-in class (`tab-in-left|right`, `cal-in-left|right`); `.view`
  and `.cal-card` are `touch-action: pan-y` so vertical scroll is untouched; mouse clicks and tab
  buttons keep the View Transition path.
- **Quick chips.** Setting `quick_chips` holds four distinct whole minutes `1..1440` as `a,b,c,d`
  (defaults 30,35,40,45). `parseQuickChips` rejects any malformed list back to the defaults and
  sorts ascending; the run sheet reads chips from `store.quickChips()`. Settings shows four
  full-width inputs that save on change; non-numeric/out-of-range and duplicates are refused with
  a toast and the previous values are rendered back. The setting syncs like any other.
- **JSON import.** `parseImport(text, today)` reads the shape `exportJson()` writes: arrays
  `runs`/`places`/`rain` and `settings` as a key->value map (array of Setting rows also accepted).
  Refuses non-JSON ("That file is not valid JSON."), a file with none of the keys
  `runs`/`places`/`rain`/`settings` ("That file is not a Banked export."), inputs over
  `IMPORT_MAX_CHARS = 2_000_000` characters, and files larger than one sync push ("That file is
  too large to import."): at most `LIMITS.push` rows per table (5000 runs / 2000 places / 2000
  rain / 500 settings) and `LIMITS.totalRows` (8000) in total, because every accepted row is
  marked dirty and one push is capped at that size; the UI also refuses files over
  `LIMITS.bodyBytes` (2 MB). Every row goes through the same
  `cleanRun`/`cleanPlace`/`cleanRain(today)`/`cleanSetting` validators the Worker uses; runs dated
  after today or rows whose timestamps are in the future (beyond one day of clock skew) are
  skipped and counted like invalid rows. `Store.importData` merges per key last-write-wins with
  the same rule sync uses (an equal `updatedAt` with different content replaces; an identical
  row is a no-op), marks accepted rows dirty so the next sync pushes them, and only fills
  settings keys that are missing locally with a minimal stamp of 1 so any real edit wins over
  the imported value. Settings shows Export / Import side by side; the toast reports the counts
  and skipped rows.
- **Bundle.** Round 2 build: app.js about 71.1 kB minified, styles.css about 40.3 kB (round 1 was
  54.9 / 30.5); still zero runtime dependencies.
- **Round 2 review fixes.** After the first jury round: import capped at one sync push (a larger
  file could never be pushed and left the sync queue permanently rejected); runs dated after today
  and rows with future timestamps skipped at import; imported settings stamp 1; `importData`
  merges through a Map (linear, not quadratic) and skips identical rows; `goalMinutes` clamped to
  60..600; `nextStamp` capped at `LIMITS.timeMax`; `last_minutes` parsed only when all digits; a
  second tap on Save during the sheet close animation is ignored; the badge toast recomputes at
  show time and is skipped if the run was undone, and a plain toast clears the action window;
  reduced motion also zeroes animation delays.

## Badging 2.0 (round 3)

All badge state is derived from the existing four tables (runs, places, rain, settings) — no
schema change, no migration, nothing new to sync. `src/shared/badges.ts` computes `Metrics`
(adding streak, comebacks, rain checks, weekend runs, longest run and longest measured km) and
the 11 career families (47 tiers) plus the season medallion; the client only renders.

- **Medal reveal.** When a save earns unseen badges, the ids are marked seen only when the
  reveal actually shows, and a full-screen overlay cycles one card per badge. It waits until
  any Undo action window closes (`actionToastRemaining` + 250 ms) and recomputes at show time,
  so a run undone inside the window reveals nothing. Dismissed with Next (the last one says
  Nice). Purely client; `prefers-reduced-motion` collapses every animation. Seen ids stay in
  localStorage as before.
- **City-stamp passport.** `src/shared/passport.ts` groups stamps by country: one stamp per
  place, `stampKeyOf({ placeId, siteId })` returns `placeId` today and `placeId:siteId` when
  per-city jogging sites exist later, and `cities` counts unique places so several sites in
  one city stay one stamp. Stamps carry place, date of first run and run count; the sheet is
  horizontally snapping paper pages (`#f4eddf`), each stamp rotated deterministically from
  its key (`stampRotation`) and inked from one of three colours. `siteId` and `siteName` are
  optional fields on the stamp type so adding sites later is additive.
- **Material ladder.** Six rungs map 1:1 to tier index (`materialOfTier`, `MATERIAL_COUNT =
  6`): I bronze, II steel, III silver, IV gold, V champagne, VI coral enamel. CSS classes
  `.mat-1`…`.mat-6` set `--m-ink`/`--m-on` for both themes; medals, tier chips, the reveal
  coin and the cabinet rungs share them. A completed family (all tiers earned) gets a crown
  glyph; no separate data.
- **Six new families.** Streak (3/7/14/30/100 days), Comebacks (a run after 2+ weeks off:
  1 tier), Rain check artist (1/5/20 checks), Weekender (5/25/100 weekend runs), Longest run
  (45/60/90/120 min: 4 tiers) and Big day (single-run 10K, half and marathon: 3 tiers) join
  the existing five (runs, time, measured km, perfect weeks, countries) — 11 families, 47
  career tiers, plus the unchanged yearly season medallion (150 runs).
- **Yearbook card + PNG.** `src/shared/yearbook.ts` builds one entry per year with runs:
  total runs/minutes/km, cities, countries, perfect weeks, best month, longest streak and
  season medal state. The sheet renders the hierarchy; `exportYearbook` paints a 1080×1350
  canvas poster (`src/client/poster.ts`, no dependencies) and downloads `banked-<year>.png`
  via `URL.createObjectURL`. If the canvas fails it toasts and does not fake a file.
- **Trophy cabinet.** The flat badge grid is replaced by family cards: header (icon, name,
  current/next, chevron), a shelf row of 48 px medals (earned in full-colour material, locked
  as dim dashed silhouettes with their numeral still readable) and progress to the next tier.
  Tapping a rung opens the existing badge sheet.
- **Bundle.** Round 3 build: app.js about 86.9 kB minified, styles.css about 54.4 kB
  (round 2 was 71.1 / 40.3); zero runtime dependencies.

## Jogging sites per city (round 4)

Sites are a new synced table (`sites`) plus `runs.site_id` (`''` = city-level run), added by
the additive migration `0002_sites.sql`. Old rows, old stamps and old clients keep working:
missing `siteId` and missing `sites` default to empty everywhere.

- **Ids and validation.** `siteIdFor(placeId, name)` is `s_` + FNV-1a of the lowercased,
  whitespace-normalised `placeId|name`. The client `normalizeSiteName` trims, collapses spaces
  and capitalises words like place names; the server `cleanSite` enforces length 1..60,
  trimming/collapsing and rejects control characters. `cleanRun` accepts `siteId` or `""` and
  rejects malformed ids. `siteIdFor` normalises whitespace/case internally so callers cannot
  create a second id for the same name.
- **Sync and storage.** `sites` is a first-class table in types, validation, dirty state,
  cursors, the Worker batch/pull, import/export and local storage. `LIMITS.push.sites = 1000`
  and total rows includes sites. Old request bodies without `sites` are valid; cursors default
  `sites: 0`. Local state loads older snapshots with `sites: []` and runs missing `siteId`
  coerced to `""`.
- **Run sheet and picker.** The run sheet adds a Site row after the place row; the picker
  lists that city's sites with run counts, a "No site" choice and an add-site form. The last
  site saved for a place (`last_site_id`) is the default for the next run and for quick bank;
  the Store refuses a site id from a different place. The today card and recent list show the
  site after the city. No rename/delete UI this round.
- **Passport.** A run whose `siteId` names a live site belonging to its place gets its own
  stamp (`key placeId:siteId`, `siteName` set); missing, deleted or mismatched sites fall
  back to the city stamp (`key placeId`). `cities` still counts distinct placeIds, so two
  sites in one city are one city on the page header.
- **Badges.** New `sites` family (1/3/5/10 distinct live sites used by live runs, glyph
  passport) makes 12 families / 51 career tiers plus the season medallion. `buildHistory`
  counts distinct sites in day order; deleted sites and deleted runs are ignored;
  `computeBadges` takes an optional `sites` array so old callers still work.
- **Yearbook.** Unchanged: cities still count unique placeIds; no new yearbook field.
- **Bundle.** Round 4 build: app.js about 93.7 kB minified, styles.css about 54.5 kB
  (round 3 was 86.9 / 54.4); zero runtime dependencies.

