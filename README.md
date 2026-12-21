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
npm run test:integration   # spawns local sqld, drives the real Worker fetch handler
npm run build              # dist/: app.js, styles.css, icons, sw.js (versioned)
npm run migrate            # applies migrations/*.sql to TURSO_URL with TURSO_TOKEN
npm run deploy:preview     # wrangler versions upload
npm run deploy             # wrangler deploy
```

Local run needs `sqld` (libsql server) and a `.dev.vars` with `TURSO_URL`, `TURSO_TOKEN`,
`APP_TOKEN_HASH` (gitignored):

```bash
sqld --no-welcome --http-listen-addr 127.0.0.1:8097 -d /tmp/banked/db.sqld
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

Smoke: `curl -s /api/health`, `curl -s -o /dev/null -w '%{http_code}' -X POST /api/sync` must be 401,
then unlock in the browser and confirm `select count(*) from runs` grows.
