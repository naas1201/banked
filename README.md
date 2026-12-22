# Banked

**A time-first jogging log for the days you don't wear a watch.**

Minutes are the record. Distance is an optional extra, never inferred. One tap logs the run,
one tap excuses a rainy weekday without breaking your streak, and the countries you have run
in stack up over the years.

![Banked on a phone: weekly ring, calendar log, badges](docs/screenshot.png)

Banked is a self-hosted progressive web app: a vanilla TypeScript client, a Cloudflare Worker
in front of it, and a Turso (libSQL) database that belongs to you. No accounts, no signup,
no analytics, no third-party requests. One long access key, entered once.

## Why time first

Most running logs assume you have GPS, a watch and a healthy battery. If you jog 30 to 45
minutes on weekday mornings at random times, the only number you always have is **time**.

Banked makes that number the first-class record:

- **Minutes are canonical.** `35 min` is a complete run.
- **Kilometres are optional.** Add them on watch days; the run counts the same without them.
- **Nothing is invented.** There is no estimated distance mixed into measured kilometres. An
  optional `≈` estimate only unlocks after three measured runs and is shown separately, never
  added to the total you measured.

## What it does

- **Two-tap capture.** *I just ran* → a chip for `30 / 35 / 40 / 45` minutes (or a stepper) → *Bank*.
  The last place you ran is already selected.
- **One-tap bank.** When nothing is logged yet, the today card offers `Bank 35 min` using your
  last run's minutes and place. One tap, with an Undo toast if you mis-tap.
- **Short notes.** One optional line per run (60 characters) for context, shown on the today card
  and in the recent list.
- **Medal reveal.** Earn a new badge and a full-screen reveal takes over once the Undo window
  closes: the medal flips in over a sunburst with sparks, struck in its material, and one Next
  tap steps through each new badge.
- **Badge details.** Tap any badge, family or season medal to see its progress ring, earned
  dates, and the full tier ladder.
- **Materials by tier.** Every rung has its own metal: bronze, steel, silver, gold, champagne
  and a coral enamel crown for a completed family.
- **Trophy cabinet.** Badges sit on family shelves (51 career tiers across 12 families, plus a
  yearly season medallion); locked rungs stay visible as dim silhouettes so the next one is
  always in sight.
- **Jogging sites.** Name the park, loop or route inside a city once and it is remembered
  for that city; the run sheet defaults to it, the today card shows it, and older city-level
  runs keep their city stamps.
- **City-stamp passport.** Every place you have run in becomes a rotatable ink stamp on a
  paper page grouped by country; naming a jogging site gives it its own stamp on the same
  page. Repeated years fill the page.
- **Yearbook card.** Every year with runs gets a card (minutes, km, cities, countries, best
  month); export it as a 1080×1350 PNG poster.
- **Native gestures.** Swipe between Bank, Log and Badges; swipe the month grid on Log to change
  month.
- **Backfill.** Tap any empty day in the month grid to log a run you forgot, or edit the day
  after.
- **Streaks that respect real life.** Scheduled days are Monday to Friday. A **rain check** on
  a weekday keeps the streak without counting as a run. Weekends are free: never missed, never
  break a streak, and a weekend run still counts in totals and badges.
- **Weekly goal in minutes** (default 150, editable): a progress ring and a five-day ledger
  for the week. The four quick-minute chips on the run sheet are editable in Settings.
- **Export and import.** Download your log as JSON, import one back later; rows are validated
  with the same rules as the server and merged last-write-wins.
- **Places, country by country.** Saved as country + city, resumed automatically, and collected
  as a long-running list.
- **Badges that last years.** Twelve career families that level up across years (runs, time
  banked, measured km, perfect weeks, countries, streaks, comebacks, rain checks, weekend
  runs, longest runs, big days, jogging sites) plus one season medallion per calendar year in
  which you bank 150 runs.
- **Works with bad signal.** Everything is saved on the phone first and synced when the
  network returns. The access key never expires.
- **Installs like an app.** Add to Home Screen on iOS Safari; runs offline from a versioned
  service worker.
- **Dark and light** follow the system theme; motion respects `prefers-reduced-motion`.

## Stack

| Layer | Choice | Why |
| --- | --- | --- |
| Client | Vanilla TypeScript + CSS, bundled by esbuild | Zero runtime dependencies, about 93 kB of JS and 54 kB of CSS (the build prints exact sizes) |
| Host | Cloudflare Worker with static assets | One origin serves the shell and the API |
| Storage | Turso / libSQL via `@libsql/client/web` | Portable SQLite tables, one small database |
| Sync | Push dirty rows, pull since a cursor, last-write-wins | Boring, idempotent, retry-safe |
| Tests | `node --test` unit + integration against a real local `turso dev` | No mocks of the database |

Design decisions and their trade-offs are written down in [docs/DECISIONS.md](docs/DECISIONS.md).

## Run it locally

Requirements: Node.js 22.18 or newer (the TypeScript sources run directly), the
[Turso CLI](https://docs.turso.tech/cli/introduction) for a local libSQL server, and Wrangler
(installed with the project's dev dependencies).

```bash
npm install
npm run build
```

Create the local database and a dev vars file with one access key:

```bash
printf 'TURSO_URL=http://127.0.0.1:8097\nTURSO_TOKEN=local\nAPP_TOKEN_HASH=%s\n' \
  "$(printf '%s' 'local-test-key-0001' | sha256sum | cut -d' ' -f1)" > .dev.vars
```

Start the database in one terminal, then the app in another:

```bash
# terminal 1
turso dev --db-file /tmp/banked.db --http-listen-addr 127.0.0.1:8097

# terminal 2
TURSO_URL=http://127.0.0.1:8097 TURSO_TOKEN=local npm run migrate
npm run dev
```

Open <http://127.0.0.1:8787> and paste `local-test-key-0001` as the access key.

## Deploy your own

You need a Cloudflare account, a Turso database, and one long random access key
(16 characters or more; `openssl rand -base64 32` is a good source).

```bash
wrangler secret put TURSO_URL      # https://<db>-<org>.<region>.turso.io
wrangler secret put TURSO_TOKEN    # database-scoped token
wrangler secret put APP_TOKEN_HASH # lowercase sha256 hex of the access key
TURSO_URL=... TURSO_TOKEN=... npm run migrate
npm run deploy
```

The Worker stores only the SHA-256 of the key and compares in constant time. Rotating the key
is `wrangler secret put APP_TOKEN_HASH` with a new hash; the app then shows *Enter new key* and
swaps the key while keeping the runs already on the phone.

Rollback: `npx wrangler rollback` restores the previous uploaded version; migrations are
additive (`create table if not exists`), so no schema rollback is needed.

### Configuration

| Variable | Where | Purpose |
| --- | --- | --- |
| `TURSO_URL` | Worker secret | libSQL endpoint, `libsql://...` or `http://127.0.0.1:<port>` locally |
| `TURSO_TOKEN` | Worker secret | Database token (local `turso dev` accepts any value) |
| `APP_TOKEN_HASH` | Worker secret | Lowercase SHA-256 hex of the bearer key the phone sends |

No secret is ever bundled into the client; the Worker reads them from its environment only.

## API

All data routes require `Authorization: Bearer <access key>`. JSON in, JSON out, `no-store`.

| Route | Method | Behaviour |
| --- | --- | --- |
| `/api/health` | `GET`, `HEAD` | `200 {"ok":true,"app":"banked","time":...}` without a key |
| `/api/auth` | `POST` | Validates the key, `200 {"ok":true}` or `401` |
| `/api/sync` | `POST` | Push changes, pull rows newer than `since` |

`POST /api/sync` body:

```json
{
  "since": { "runs": 0, "places": 0, "sites": 0, "rain": 0, "settings": 0 },
  "changes": {
    "runs": [],
    "places": [],
    "sites": [],
    "rain": [],
    "settings": []
  }
}
```

Response: `{ "serverTime": <ms>, "since": { ... }, "changes": { "runs": [...], "places": [...], "sites": [...], "rain": [...], "settings": [...] } }`. Older clients that omit `sites` and `siteId` keep working; both default to empty.

- Every row carries `updatedAt` (client clock, milliseconds) and a soft-delete flag
  (`deleted: 0 | 1`). Conflicts resolve last-write-wins per row; a newer local row is never
  overwritten by an older incoming one.
- Rain checks are weekday-only dates (`YYYY-MM-DD`) and may not be later than the current date
  in the app's time zone (`Asia/Manila`), enforced server-side.
- Unknown fields are dropped, every field is validated, the body is capped at 2 MB, and SQL is
  parameterized. `401` for a bad key, `429` after 30 failures from one address in 5 minutes,
  `400` on invalid JSON or body, `413` over the cap, `502` if the database fails.

## Tests and checks

```bash
npm run typecheck          # tsc --noEmit, strict, no unused locals
npm test                   # unit suite: dates, streaks, badges/materials/passport/yearbook, sites, sync merge, validation, retries
npm run test:integration   # spawns turso dev and drives the real Worker fetch handler
```

The integration suite covers the auth matrix, throttling, the body cap, last-write-wins,
soft deletes, the future rain-check refusal, idempotent migrations and the `502` path, against
a real libSQL server rather than a fake.

## Project layout

```
src/shared/     pure logic shared by client, Worker and tests
                dates, stats (streak, totals), badges, passport, yearbook, places, sites, sync merge, validation
src/client/     the PWA: store, sync engine, api client, views (cabinet, passport, yearbook), poster canvas, styles
src/worker/     Worker fetch handler and the libSQL queries
migrations/     versioned SQL, applied by scripts/migrate.ts
public/         icons, manifest, robots.txt, service worker template
scripts/        build (esbuild + service worker version), migrate, icon generator
tests/          unit tests and the integration suite
docs/           screenshot, design decisions
```

## Security model

- Single user, single key. The server holds a SHA-256 hash, never the key. Wrong keys are
  throttled per IP inside the isolate; the correct key still works while an address is locked
  out and clears its failure count.
- The database token is database-scoped and lives only as a Worker secret. The client never
  sees a database credential.
- Per-field validation on every sync, parameterized SQL only, schema-level checks for the
  bounds SQLite can express, and a 2 MB body cap.
- `robots.txt` disallows everything and pages carry `noindex, nofollow`: this is a personal
  log, not a public site.
- API responses are JSON with `Cache-Control: no-store`, `X-Content-Type-Options: nosniff` and
  `Referrer-Policy: no-referrer`; there are no CORS headers, so other origins cannot read them.

## iPhone install

1. Open the URL in Safari, paste the access key once (it stays on the phone).
2. Share → Add to Home Screen.
3. The icon is a snapshot: delete and re-add it if the mark ever changes.

## Known limits

Deliberate for a single-owner app: last-write-wins on client clocks (one phone is assumed),
rain checks cannot be placed in the future, no weekend scheduling, no pagination on pull, no
push notifications, no social features, no GPS or time-of-day analytics. Notes are plain text
capped at 60 characters. Jogging sites are add/select only for now (no rename or delete UI),
and older city-level runs stay that way until edited. See
[docs/DECISIONS.md](docs/DECISIONS.md) for the full list and the reasoning.

## License

[MIT + NO CLAUDE (MITNC-1.0)](LICENSE): MIT-style terms for everyone except Anthropic, PBC,
its affiliates, and the people, crawlers, models and pipelines acting for them. That makes it
source-available rather than OSI open source, which is the point. The full terms are in
[`LICENSE`](LICENSE); the license text comes from
[the-shop/mitnc](https://github.com/the-shop/mitnc).
