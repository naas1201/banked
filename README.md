# Banked

Time-first jogging PWA: one tap logs the minutes you ran, km is optional, a weekday streak
survives a rain check, countries collect over time, badges stack for years.

- `src/shared/` pure logic (dates, streak, totals, badges, sync merge, validation), also imported by
  the Worker and by `node --test`.
- `src/client/` the PWA: vanilla TS, one render function, service worker, tokens-based CSS.
- `src/worker/` `/api/auth`, `/api/sync`, `/api/health` on Turso via `@libsql/client/web`.
- `migrations/0001_init.sql` runs, places, rain_checks, settings.

## Commands

```bash
npm install
npm run typecheck          # tsc --noEmit
npm test                   # unit suite (node:test on .ts)
npm run test:integration   # spawns turso dev (local sqld), drives the real Worker fetch handler
npm run build              # dist/: app.js, styles.css, icons, sw.js (versioned)
npm run migrate            # applies migrations/*.sql to TURSO_URL with TURSO_TOKEN
npm run deploy:preview     # wrangler versions upload
npm run deploy             # wrangler deploy
```

Local run needs `sqld` (libsql server) and a `.dev.vars` with `TURSO_URL`, `TURSO_TOKEN`,
`APP_TOKEN_HASH` (gitignored). Create it first; the hash is the sha256 of the key you will paste:

```bash
printf 'TURSO_URL=http://127.0.0.1:8097\nTURSO_TOKEN=local\nAPP_TOKEN_HASH=%s\n' \
  "$(printf '%s' 'local-test-key-0001' | sha256sum | cut -d' ' -f1)" > .dev.vars
```


```bash
npm run build
sqld --no-welcome --http-listen-addr 127.0.0.1:8097 -d /tmp/banked/db.sqld
TURSO_URL=http://127.0.0.1:8097 TURSO_TOKEN=local npm run migrate   # needed before the first sync
node -e "console.log(require('crypto').createHash('sha256').update(process.argv[1]).digest('hex'))" "<app key>"
wrangler dev --port 8787 --ip 127.0.0.1
```

## iPhone install

1. Open the URL in Safari, paste the app key once (it stays in localStorage).
2. Share -> Add to Home Screen.
3. The icon is a snapshot: delete and re-add it if the mark ever changes.

## Deploy checklist

```bash
wrangler secret put TURSO_URL      # https://<db>-<org>.<region>.turso.io
wrangler secret put TURSO_TOKEN    # database-scoped token
wrangler secret put APP_TOKEN_HASH # sha256 of the key the owner pastes
npm run build && npm run deploy
```

Rollback: `npx wrangler rollback` restores the previous uploaded version; the migration is additive
only (create table if not exists), so no schema rollback is needed. A production deploy is the
owner's call, not part of a routine change.

Smoke:

```bash
BASE=https://banked.<your-subdomain>.workers.dev
curl -s "$BASE/api/health"                                          # 200 JSON
curl -s -o /dev/null -w '%{http_code}\n' -X POST "$BASE/api/sync"    # 401
curl -s "$BASE/manifest.webmanifest" | head -c 80                    # JSON manifest
```

Then unlock in the browser with the app key, log a run, and confirm `select count(*) from runs`
grows on the database.
