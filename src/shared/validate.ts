import type { ChangeSet, Cursors, Place, RainCheck, Run, Setting, Site, SyncRequest } from "./types.ts";
import { weekday } from "./dates.ts";
import { isValidDate } from "./dates.ts";

export const LIMITS = {
  idLen: 64,
  noteLen: 60,
  nameLen: 60,
  reasonLen: 140,
  settingValueLen: 200,
  minutesMax: 1440,
  kmMax: 200,
  push: { runs: 5000, places: 2000, sites: 1000, rain: 2000, settings: 500 },
  totalRows: 8000,
  bodyBytes: 2_000_000,
  timeMax: 4102444800000, // 2100-01-01
} as const;

const CTRL = /[\u0000-\u001f\u007f]/;
const ID_RE = /^[A-Za-z0-9_:.-]{1,64}$/;
const KEY_RE = /^[a-z][a-z0-9_]{0,39}$/;

export function cleanText(value: unknown, max: number, min = 0): string | null {
  if (typeof value !== "string") return null;
  if (CTRL.test(value)) return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

function cleanId(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!ID_RE.test(value)) return null;
  return value;
}

function cleanTime(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) return null;
  if (value < 1 || value > LIMITS.timeMax) return null;
  return value;
}

function cleanFlag(value: unknown): 0 | 1 | null {
  if (value === 0 || value === false) return 0;
  if (value === 1 || value === true) return 1;
  return null;
}

export function cleanRun(raw: unknown): Run | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = cleanId(r.id);
  const date = typeof r.date === "string" && isValidDate(r.date) ? r.date : null;
  const minutes = typeof r.minutes === "number" && Number.isInteger(r.minutes) && r.minutes >= 1 && r.minutes <= LIMITS.minutesMax ? r.minutes : null;
  let km: number | null = null;
  if (r.km !== null && r.km !== undefined && r.km !== "") {
    if (typeof r.km !== "number" || !Number.isFinite(r.km) || r.km < 0 || r.km > LIMITS.kmMax) return null;
    km = Math.round(r.km * 100) / 100;
  }
  const placeId = r.placeId === "" || r.placeId === undefined || r.placeId === null ? "" : cleanId(r.placeId);
  const siteId = r.siteId === "" || r.siteId === undefined || r.siteId === null ? "" : cleanId(r.siteId);
  const note = cleanText(r.note ?? "", LIMITS.noteLen);
  const deleted = cleanFlag(r.deleted ?? 0);
  const createdAt = cleanTime(r.createdAt);
  const updatedAt = cleanTime(r.updatedAt);
  if (!id || !date || minutes === null || placeId === null || siteId === null || note === null || deleted === null || createdAt === null || updatedAt === null) return null;
  return { id, date, minutes, km, placeId, siteId, note, deleted, createdAt, updatedAt: Math.max(updatedAt, createdAt) };
}

export function cleanPlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const id = cleanId(p.id);
  const country = cleanText(p.country, LIMITS.nameLen, 1);
  const city = cleanText(p.city, LIMITS.nameLen, 1);
  const deleted = cleanFlag(p.deleted ?? 0);
  const createdAt = cleanTime(p.createdAt);
  const updatedAt = cleanTime(p.updatedAt);
  if (!id || !country || !city || deleted === null || createdAt === null || updatedAt === null) return null;
  return { id, country, city, deleted, createdAt, updatedAt: Math.max(updatedAt, createdAt) };
}

export function cleanSite(raw: unknown): Site | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const id = cleanId(s.id);
  const placeId = typeof s.placeId === "string" && s.placeId.length > 0 ? cleanId(s.placeId) : null;
  const name = cleanText(s.name, LIMITS.nameLen, 1);
  const deleted = cleanFlag(s.deleted ?? 0);
  const createdAt = cleanTime(s.createdAt);
  const updatedAt = cleanTime(s.updatedAt);
  if (!id || !placeId || !name || deleted === null || createdAt === null || updatedAt === null) return null;
  return { id, placeId, name, deleted, createdAt, updatedAt: Math.max(updatedAt, createdAt) };
}

export function cleanRain(raw: unknown, today: string): RainCheck | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const weekdaysOnly = typeof r.date === "string" && isValidDate(r.date) && weekday(r.date) <= 5;
  const date = weekdaysOnly && (today as string) && (r.date as string) <= today ? (r.date as string) : null;
  const reason = cleanText(r.reason ?? "", LIMITS.reasonLen);
  const deleted = cleanFlag(r.deleted ?? 0);
  const createdAt = cleanTime(r.createdAt);
  const updatedAt = cleanTime(r.updatedAt);
  if (!date || reason === null || deleted === null || createdAt === null || updatedAt === null) return null;
  return { date, reason, deleted, createdAt, updatedAt: Math.max(updatedAt, createdAt) };
}

export function cleanSetting(raw: unknown): Setting | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as Record<string, unknown>;
  const key = typeof s.key === "string" && KEY_RE.test(s.key) ? s.key : null;
  const value = cleanTextAllowEmpty(s.value, LIMITS.settingValueLen);
  const updatedAt = cleanTime(s.updatedAt);
  if (!key || value === null || updatedAt === null) return null;
  return { key, value, updatedAt };
}

function cleanTextAllowEmpty(value: unknown, max: number): string | null {
  if (typeof value !== "string") return null;
  if (CTRL.test(value)) return null;
  if (value.length > max) return null;
  return value;
}

export function cleanChangeSet(raw: unknown, today: string): ChangeSet | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  const list = (v: unknown): unknown[] => (v === undefined || v === null ? [] : Array.isArray(v) ? v : [null] as unknown[]);
  const runsRaw = list(c.runs);
  const placesRaw = list(c.places);
  const sitesRaw = list(c.sites);
  const rainRaw = list(c.rain);
  const settingsRaw = list(c.settings);
  if (runsRaw.length > LIMITS.push.runs) return null;
  if (placesRaw.length > LIMITS.push.places) return null;
  if (sitesRaw.length > LIMITS.push.sites) return null;
  if (rainRaw.length > LIMITS.push.rain) return null;
  if (settingsRaw.length > LIMITS.push.settings) return null;
  if (runsRaw.length + placesRaw.length + sitesRaw.length + rainRaw.length + settingsRaw.length > LIMITS.totalRows) return null;

  const runs: Run[] = [];
  for (const r of runsRaw) {
    const clean = cleanRun(r);
    if (!clean) return null;
    runs.push(clean);
  }
  const places: Place[] = [];
  for (const r of placesRaw) {
    const clean = cleanPlace(r);
    if (!clean) return null;
    places.push(clean);
  }
  const sites: Site[] = [];
  for (const r of sitesRaw) {
    const clean = cleanSite(r);
    if (!clean) return null;
    sites.push(clean);
  }
  const rain: RainCheck[] = [];
  for (const r of rainRaw) {
    const clean = cleanRain(r, today);
    if (!clean) return null;
    rain.push(clean);
  }
  const settings: Setting[] = [];
  for (const r of settingsRaw) {
    const clean = cleanSetting(r);
    if (!clean) return null;
    settings.push(clean);
  }
  return { runs, places, sites, rain, settings };
}

export function cleanCursors(raw: unknown): Cursors | null {
  if (raw === undefined || raw === null) return { runs: 0, places: 0, sites: 0, rain: 0, settings: 0 };
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  const one = (v: unknown): number | null => (v === undefined || v === null ? 0 : typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= LIMITS.timeMax ? v : null);
  const runs = one(c.runs);
  const places = one(c.places);
  const sites = one(c.sites);
  const rain = one(c.rain);
  const settings = one(c.settings);
  if (runs === null || places === null || sites === null || rain === null || settings === null) return null;
  return { runs, places, sites, rain, settings };
}

export function cleanSyncRequest(raw: unknown, today: string): SyncRequest | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  const since = cleanCursors(r.since);
  const changes = r.changes === undefined ? { runs: [], places: [], sites: [], rain: [], settings: [] } : cleanChangeSet(r.changes, today);
  if (!since || !changes) return null;
  return { since, changes };
}
