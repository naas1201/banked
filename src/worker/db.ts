import { createClient, type Client } from "@libsql/client/web";
import type { ChangeSet, Cursors, Run, Place, RainCheck, Setting, Site, SyncRequest, SyncResponse } from "../shared/types.ts";
import { emptyChangeSet } from "../shared/types.ts";

export type DbEnv = { TURSO_URL?: string; TURSO_TOKEN?: string };

export function dbFor(env: DbEnv): Client | null {
  if (!env.TURSO_URL || !env.TURSO_TOKEN) return null;
  return createClient({ url: env.TURSO_URL, authToken: env.TURSO_TOKEN });
}

async function applyChanges(db: Client, changes: ChangeSet): Promise<void> {
  const stmts: { sql: string; args: (string | number | null)[] }[] = [];

  for (const r of changes.runs) {
    stmts.push({
      sql: `insert into runs (id, date, minutes, km, place_id, site_id, note, deleted, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            on conflict(id) do update set
              date = excluded.date, minutes = excluded.minutes, km = excluded.km,
              place_id = excluded.place_id, site_id = excluded.site_id, note = excluded.note,
              deleted = excluded.deleted, updated_at = excluded.updated_at
            where excluded.updated_at >= runs.updated_at`,
      args: [r.id, r.date, r.minutes, r.km, r.placeId, r.siteId, r.note, r.deleted, r.createdAt, r.updatedAt],
    });
  }
  for (const p of changes.places) {
    stmts.push({
      sql: `insert into places (id, country, city, deleted, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?)
            on conflict(id) do update set
              country = excluded.country, city = excluded.city, deleted = excluded.deleted,
              updated_at = excluded.updated_at
            where excluded.updated_at >= places.updated_at`,
      args: [p.id, p.country, p.city, p.deleted, p.createdAt, p.updatedAt],
    });
  }
  for (const s of changes.sites) {
    stmts.push({
      sql: `insert into sites (id, place_id, name, deleted, created_at, updated_at)
            values (?, ?, ?, ?, ?, ?)
            on conflict(id) do update set
              place_id = excluded.place_id, name = excluded.name, deleted = excluded.deleted,
              updated_at = excluded.updated_at
            where excluded.updated_at >= sites.updated_at`,
      args: [s.id, s.placeId, s.name, s.deleted, s.createdAt, s.updatedAt],
    });
  }
  for (const r of changes.rain) {
    stmts.push({
      sql: `insert into rain_checks (date, reason, deleted, created_at, updated_at)
            values (?, ?, ?, ?, ?)
            on conflict(date) do update set
              reason = excluded.reason, deleted = excluded.deleted,
              updated_at = excluded.updated_at
            where excluded.updated_at >= rain_checks.updated_at`,
      args: [r.date, r.reason, r.deleted, r.createdAt, r.updatedAt],
    });
  }
  for (const s of changes.settings) {
    stmts.push({
      sql: `insert into settings (key, value, updated_at) values (?, ?, ?)
            on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at
            where excluded.updated_at >= settings.updated_at`,
      args: [s.key, s.value, s.updatedAt],
    });
  }
  if (stmts.length) await db.batch(stmts, "write");
}

async function pullChanges(db: Client, since: Cursors): Promise<{ changes: ChangeSet; since: Cursors }> {
  const changes = emptyChangeSet();
  const next: Cursors = { ...since };

  const runs = await db.execute({
    sql: `select id, date, minutes, km, place_id, site_id, note, deleted, created_at, updated_at
          from runs where updated_at > ? order by updated_at, id`,
    args: [since.runs],
  });
  for (const row of runs.rows) {
    const r: Run = {
      id: String(row.id),
      date: String(row.date),
      minutes: Number(row.minutes),
      km: row.km === null ? null : Number(row.km),
      placeId: String(row.place_id),
      siteId: String(row.site_id ?? ""),
      note: String(row.note),
      deleted: Number(row.deleted) === 1 ? 1 : 0,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
    changes.runs.push(r);
    if (r.updatedAt > next.runs) next.runs = r.updatedAt;
  }

  const places = await db.execute({
    sql: `select id, country, city, deleted, created_at, updated_at
          from places where updated_at > ? order by updated_at, id`,
    args: [since.places],
  });
  for (const row of places.rows) {
    const p: Place = {
      id: String(row.id),
      country: String(row.country),
      city: String(row.city),
      deleted: Number(row.deleted) === 1 ? 1 : 0,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
    changes.places.push(p);
    if (p.updatedAt > next.places) next.places = p.updatedAt;
  }

  const sites = await db.execute({
    sql: `select id, place_id, name, deleted, created_at, updated_at
          from sites where updated_at > ? order by updated_at, id`,
    args: [since.sites],
  });
  for (const row of sites.rows) {
    const s: Site = {
      id: String(row.id),
      placeId: String(row.place_id),
      name: String(row.name),
      deleted: Number(row.deleted) === 1 ? 1 : 0,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
    changes.sites.push(s);
    if (s.updatedAt > next.sites) next.sites = s.updatedAt;
  }

  const rain = await db.execute({
    sql: `select date, reason, deleted, created_at, updated_at
          from rain_checks where updated_at > ? order by updated_at, date`,
    args: [since.rain],
  });
  for (const row of rain.rows) {
    const r: RainCheck = {
      date: String(row.date),
      reason: String(row.reason),
      deleted: Number(row.deleted) === 1 ? 1 : 0,
      createdAt: Number(row.created_at),
      updatedAt: Number(row.updated_at),
    };
    changes.rain.push(r);
    if (r.updatedAt > next.rain) next.rain = r.updatedAt;
  }

  const settings = await db.execute({
    sql: `select key, value, updated_at from settings where updated_at > ? order by updated_at, key`,
    args: [since.settings],
  });
  for (const row of settings.rows) {
    const s: Setting = { key: String(row.key), value: String(row.value), updatedAt: Number(row.updated_at) };
    changes.settings.push(s);
    if (s.updatedAt > next.settings) next.settings = s.updatedAt;
  }

  return { changes, since: next };
}

export async function syncRequest(db: Client, req: SyncRequest, serverTime: number): Promise<SyncResponse> {
  await applyChanges(db, req.changes);
  const pulled = await pullChanges(db, req.since);
  return { serverTime, since: pulled.since, changes: pulled.changes };
}
