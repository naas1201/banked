import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn, type ChildProcess } from "node:child_process";
import { createServer } from "node:net";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createClient, type Client } from "@libsql/client/web";
import { handle, type Env } from "../../src/worker/index.ts";
import { splitStatements } from "../../scripts/sql.ts";

let PORT = 0;
let BASE = "";
const UNLOCK = "only-locally-used-test-passphrase";
const dir = mkdtempSync(join(tmpdir(), "banked-it-"));
let server: ChildProcess;
let dbUrl = "";
let dbToken = "";
let hash = "";
let env: Env;
let db: Client;

async function waitForServer(): Promise<void> {
  for (let i = 0; i < 100; i++) {
    try {
      const res = await fetch(`${BASE}/v2/pipeline`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ requests: [{ type: "execute", stmt: { sql: "select 1" } }] }),
      });
      if (res.status < 500) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 150));
  }
  throw new Error("turso dev did not start");
}

function call(path: string, init: RequestInit = {}, e: Env = env, ip = "198.51.100.1"): Promise<Response> {
  const headers = new Headers(init.headers ?? {});
  if (!headers.has("cf-connecting-ip")) headers.set("cf-connecting-ip", ip);
  return handle(new Request(`https://app.test${path}`, { ...init, headers }), e, 1_800_000_000_000);
}

const syncBody = (since: Record<string, number>, changes: Record<string, unknown[]> = {}) =>
  JSON.stringify({ since, changes: { runs: [], places: [], rain: [], settings: [], ...changes } });

const run1 = {
  id: "11111111-1111-4111-8111-111111111111",
  date: "2026-11-09",
  minutes: 35,
  km: null,
  placeId: "p_1234abcd",
  siteId: "",
  note: "",
  deleted: 0,
  createdAt: 1000,
  updatedAt: 2000,
};

async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

before(async () => {
  PORT = await freePort();
  BASE = `http://127.0.0.1:${PORT}`;
  dbUrl = BASE;
  const dbFile = join(dir, "banked.db");
  server = spawn("turso", ["dev", "--db-file", dbFile, "--port", String(PORT)], { stdio: ["ignore", "pipe", "pipe"], detached: true });
  let stderr = "";
  server.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
  server.on("error", (err) => { stderr += String(err); });
  try {
    await waitForServer();
  } catch (err) {
    console.error("turso dev output:", stderr);
    stopServer();
    throw err;
  }
  const migrationsDir = new URL("../../migrations/", import.meta.url);
  const files = readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();
  for (let pass = 0; pass < 2; pass++) {
    db = createClient({ url: dbUrl });
    for (const file of files) {
      const statements = splitStatements(readFileSync(new URL(file, migrationsDir), "utf8"));
      for (const stmt of statements) {
        // additive migrations: 0002 alter table is applied once by skipping duplicate-column on rerun
        try {
          await db.execute(stmt);
        } catch (err) {
          if (pass === 1 && /duplicate column/i.test(String(err))) continue;
          throw err;
        }
      }
    }
  }
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(UNLOCK));
  hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  dbToken = "local-dev-token"; // local sqld runs without auth; the field must still be non-empty
  env = { TURSO_URL: dbUrl, TURSO_TOKEN: dbToken, APP_TOKEN_HASH: hash };
});

function stopServer(): void {
  if (!server || server.pid === undefined) return;
  try {
    process.kill(-server.pid, "SIGKILL"); // the group: turso dev spawns sqld
  } catch {
    try { server.kill("SIGKILL"); } catch { /* already gone */ }
  }
  server.stdout?.destroy();
  server.stderr?.destroy();
}

after(async () => {
  stopServer();
  rmSync(dir, { recursive: true, force: true });
});

test("health answers without a key", async () => {
  const head = await call("/api/health", { method: "HEAD" });
  assert.equal(head.status, 200);
  const res = await call("/api/health");
  assert.equal(res.status, 200);
  const body = (await res.json()) as { ok: boolean; app: string };
  assert.equal(body.ok, true);
  assert.equal(body.app, "banked");
  assert.equal(res.headers.get("cache-control"), "no-store");
});

test("sync refuses every missing, malformed or wrong key", async () => {
  const cases: [string, Record<string, string>][] = [
    ["no header", {}],
    ["short token", { authorization: "Bearer abc" }],
    ["wrong key", { authorization: "Bearer " + "z".repeat(32) }],
    ["wrong scheme", { authorization: `Basic ${UNLOCK}` }],
    ["hash-shaped key", { authorization: `Bearer ${hash}` }],
  ];
  for (const [label, headers] of cases) {
    const res = await call("/api/sync", { method: "POST", headers, body: syncBody({}) });
    assert.equal(res.status, 401, label);
    assert.deepEqual(await res.json(), { error: "unauthorized" });
  }
});

test("the right key syncs and round-trips a run, a place and a setting", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const res = await call("/api/sync", {
    method: "POST",
    headers,
    body: syncBody(
      {},
      {
        runs: [run1],
        places: [{ id: "p_1234abcd", country: "Philippines", city: "Makati", deleted: 0, createdAt: 1000, updatedAt: 2000 }],
        settings: [{ key: "goal_minutes", value: "150", updatedAt: 2000 }],
      },
    ),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { since: Record<string, number>; changes: Record<string, { updatedAt: number }[]>; serverTime: number };
  assert.equal(body.changes.runs.length, 1);
  assert.equal(body.changes.places.length, 1);
  assert.equal(body.changes.settings.length, 1);
  assert.equal(body.since.runs, 2000);
  assert.equal(body.serverTime, 1_800_000_000_000);

  // the row really is in SQLite, read back with a direct query
  const rows = await db.execute("select id, minutes, km from runs");
  assert.equal(rows.rows.length, 1);
  assert.equal(Number(rows.rows[0].minutes), 35);

  // a fresh device pulling from zero gets everything
  const pull = await call("/api/sync", { method: "POST", headers, body: syncBody({}) });
  const pulled = (await pull.json()) as { changes: { runs: { id: string }[] } };
  assert.equal(pulled.changes.runs[0].id, run1.id);
});

test("sites sync round trip with a run siteId and old requests without sites still work", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const site = { id: "s_1234abcd", placeId: "p_1234abcd", name: "Rizal Park", deleted: 0, createdAt: 3000, updatedAt: 3000 };
  const runWithSite = { ...run1, id: "33333333-3333-4333-8333-333333333333", date: "2026-11-12", siteId: "s_1234abcd", createdAt: 3100, updatedAt: 3100 };
  const res = await call("/api/sync", { method: "POST", headers, body: JSON.stringify({ since: {}, changes: { runs: [runWithSite], places: [], sites: [site], rain: [], settings: [] } }) });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { changes: { runs: { id: string; siteId: string }[]; sites: { id: string; name: string }[] }; since: { sites: number } };
  assert.equal(body.changes.sites.length, 1);
  assert.equal(body.changes.sites[0].name, "Rizal Park");
  assert.equal(body.changes.runs.find((r) => r.id === runWithSite.id)?.siteId, "s_1234abcd");
  assert.equal(body.since.sites, 3000);
  const dbRun = await db.execute("select site_id from runs where id = ?", [runWithSite.id]);
  assert.equal(String(dbRun.rows[0].site_id), "s_1234abcd");

  // an old client request with no sites key and no siteId still accepted
  const oldRun = { ...run1, id: "44444444-4444-4444-8444-444444444444", date: "2026-11-13", createdAt: 3200, updatedAt: 3200 };
  delete (oldRun as Record<string, unknown>).siteId;
  const oldRes = await call("/api/sync", { method: "POST", headers, body: JSON.stringify({ since: { runs: 0, places: 0, rain: 0, settings: 0 }, changes: { runs: [oldRun], places: [], rain: [], settings: [] } }) });
  assert.equal(oldRes.status, 200);
  const oldBody = (await oldRes.json()) as { changes: { runs: { id: string; siteId: string }[] } };
  assert.equal(oldBody.changes.runs.find((r) => r.id === oldRun.id)?.siteId, "");
});

test("cursor pull returns only rows newer than the cursor", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const res = await call("/api/sync", { method: "POST", headers, body: syncBody({ runs: 5000, places: 5000, sites: 5000, rain: 5000, settings: 5000 }) });
  const body = (await res.json()) as { changes: { runs: unknown[] } };
  assert.equal(body.changes.runs.length, 0);
});

test("last write wins: an older update cannot overwrite a newer row", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const stale = await call("/api/sync", {
    method: "POST",
    headers,
    body: syncBody({}, { runs: [{ ...run1, minutes: 10, updatedAt: 1500 }] }),
  });
  assert.equal(stale.status, 200);
  const rows = await db.execute("select minutes from runs where id = ?", [run1.id]);
  assert.equal(Number(rows.rows[0].minutes), 35);

  const newer = await call("/api/sync", {
    method: "POST",
    headers,
    body: syncBody({}, { runs: [{ ...run1, minutes: 42, updatedAt: 2500 }] }),
  });
  assert.equal(newer.status, 200);
  const after = await db.execute("select minutes from runs where id = ?", [run1.id]);
  assert.equal(Number(after.rows[0].minutes), 42);
});

test("a soft delete propagates to another device", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  await call("/api/sync", { method: "POST", headers, body: syncBody({}, { runs: [{ ...run1, deleted: 1, updatedAt: 3000 }] }) });
  const res = await call("/api/sync", { method: "POST", headers, body: syncBody({ runs: 1000 }) });
  const body = (await res.json()) as { changes: { runs: { deleted: number }[] } };
  assert.equal(body.changes.runs[0].deleted, 1);
  const count = await db.execute("select count(*) as n from runs where deleted = 1");
  assert.equal(Number(count.rows[0].n), 1);
});

test("malformed requests are refused before touching the database", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const before = await db.execute("select count(*) as n from runs");
  const bad = [
    ["not json", "{"],
    ["bad minutes", syncBody({}, { runs: [{ ...run1, minutes: 0 }] })],
    ["bad date", syncBody({}, { runs: [{ ...run1, date: "2026-02-30" }] })],
    ["weekend rain check", syncBody({}, { rain: [{ date: "2026-11-07", reason: "", deleted: 0, createdAt: 1, updatedAt: 1 }] })],
    ["future rain check", syncBody({}, { rain: [{ date: "2099-01-02", reason: "", deleted: 0, createdAt: 1, updatedAt: 1 }] })],
    ["negative cursor", JSON.stringify({ since: { runs: -5 }, changes: {} })],
    ["wrong content", "[]"],
  ];
  for (const [label, body] of bad) {
    const res = await call("/api/sync", { method: "POST", headers, body });
    assert.equal(res.status, 400, label);
    const out = (await res.json()) as { error: string };
    assert.ok(out.error === "invalid_json" || out.error === "invalid_body", label);
  }
  const rows = await db.execute("select count(*) as n from runs");
  assert.equal(Number(rows.rows[0].n), Number(before.rows[0].n));
});

test("routes: 405 on wrong verb, 404 on unknown, db unconfigured is 503", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}` };
  assert.equal((await call("/api/sync", { method: "GET", headers })).status, 405);
  assert.equal((await call("/api/health", { method: "POST" })).status, 405);
  assert.equal((await call("/api/unknown", { method: "POST", headers })).status, 404);
  assert.equal((await call("/api/sync", { method: "POST", headers, body: syncBody({}) }, { ...env, TURSO_URL: "" })).status, 503);
});

test("a body over the byte cap is refused with 413", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const big = JSON.stringify({ since: {}, changes: {}, pad: "x".repeat(2_100_000) });
  const res = await call("/api/sync", { method: "POST", headers, body: big });
  assert.equal(res.status, 413);
  assert.deepEqual(await res.json(), { error: "too_large" });
});

test("thirty bad keys from one address lock that address out, a good key clears the count", async () => {
  const throttledIp = "198.51.100.77";
  for (let i = 0; i < 30; i++) {
    const res = await call("/api/auth", { method: "POST", headers: { authorization: "Bearer " + "w".repeat(40) } }, env, throttledIp);
    assert.equal(res.status, 401);
  }
  const stillLocked = await call("/api/auth", { method: "POST", headers: { authorization: "Bearer " + "w".repeat(40) } }, env, throttledIp);
  assert.equal(stillLocked.status, 429);
  assert.deepEqual(await stillLocked.json(), { error: "too_many_attempts" });
  // the owner's own key is still accepted while the address is locked out, and clears the count
  const unlocked = await call("/api/auth", { method: "POST", headers: { authorization: `Bearer ${UNLOCK}` } }, env, throttledIp);
  assert.equal(unlocked.status, 200);
  const afterClear = await call("/api/auth", { method: "POST", headers: { authorization: "Bearer " + "w".repeat(40) } }, env, throttledIp);
  assert.equal(afterClear.status, 401);

  const cleanIp = "198.51.100.88";
  for (let i = 0; i < 5; i++) {
    await call("/api/auth", { method: "POST", headers: { authorization: "Bearer " + "v".repeat(40) } }, env, cleanIp);
  }
  const ok = await call("/api/auth", { method: "POST", headers: { authorization: `Bearer ${UNLOCK}` } }, env, cleanIp);
  assert.equal(ok.status, 200);
  for (let i = 0; i < 25; i++) {
    const again = await call("/api/auth", { method: "POST", headers: { authorization: "Bearer " + "u".repeat(40) } }, env, cleanIp);
    assert.equal(again.status, 401, "the successful auth reset the failure count for this address");
  }
});

test("auth endpoint confirms a key and rejects a wrong one", async () => {
  const ok = await call("/api/auth", { method: "POST", headers: { authorization: `Bearer ${UNLOCK}` } });
  assert.equal(ok.status, 200);
  assert.deepEqual(await ok.json(), { ok: true });
  const bad = await call("/api/auth", { method: "POST", headers: { authorization: "Bearer " + "q".repeat(40) } });
  assert.equal(bad.status, 401);
});

test("a bad database credential surfaces as 502, not a 200 with an empty payload", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}`, "content-type": "application/json" };
  const res = await call("/api/sync", { method: "POST", headers, body: syncBody({}) }, { ...env, TURSO_URL: "http://127.0.0.1:1" });
  assert.equal(res.status, 502);
  assert.deepEqual(await res.json(), { error: "db_error" });
});

test("missing APP_TOKEN_HASH fails closed", async () => {
  const res = await call("/api/auth", { method: "POST", headers: { authorization: `Bearer ${UNLOCK}` } }, { ...env, APP_TOKEN_HASH: "" });
  assert.equal(res.status, 401);
  const res2 = await call("/api/auth", { method: "POST", headers: { authorization: `Bearer ${UNLOCK}` } }, { ...env, APP_TOKEN_HASH: "nothex" });
  assert.equal(res2.status, 401);
});

test("a run note over 60 characters is rejected, 60 is accepted", async () => {
  const headers = { authorization: `Bearer ${UNLOCK}` };
  const base = { ...run1, id: "22222222-2222-4222-8222-222222222222", date: "2026-11-10" };
  const bad = await call("/api/sync", { method: "POST", headers, body: syncBody({}, { runs: [{ ...base, note: "x".repeat(61) }] }) });
  assert.equal(bad.status, 400);
  assert.deepEqual(await bad.json(), { error: "invalid_body" });
  const good = await call("/api/sync", { method: "POST", headers, body: syncBody({}, { runs: [{ ...base, note: "x".repeat(60) }] }) });
  assert.equal(good.status, 200);
});
