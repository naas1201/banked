import { emptyDirty, emptyState, zeroCursors } from "../shared/types.ts";
import type { LocalState, Place, RainCheck, Run } from "../shared/types.ts";
import { placeId as placeIdFor, normalizePlaceName } from "../shared/places.ts";
import { accountStart, buildDayIndex, computeStreak, liveRain, liveRuns, personalBests, placeUsage, totals, weekSummary, perfectWeeks } from "../shared/stats.ts";
import { computeBadges } from "../shared/badges.ts";
import { parseQuickChips } from "../shared/prefs.ts";
import { LIMITS } from "../shared/validate.ts";
import type { ImportPayload } from "../shared/import.ts";
import { localDateOf, monthKey } from "../shared/dates.ts";

const STATE_KEY = "banked.state.v1";
const KEY_KEY = "banked.key";
const SEEN_KEY = "banked.seen";
const PERSIST_KEY = "banked.persist";
const IDB_NAME = "banked";
const IDB_STORE = "kv";
const IDB_KEY = "app-key";

function nextStamp(prev: number): number {
  const now = Date.now();
  if (now > prev) return Math.min(now, LIMITS.timeMax);
  return prev < LIMITS.timeMax ? prev + 1 : LIMITS.timeMax;
}

export class Store {
  state: LocalState = emptyState();
  private subs = new Set<() => void>();

  load(): void {
    try {
      const raw = localStorage.getItem(STATE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Partial<LocalState>;
      this.state = {
        ...emptyState(),
        ...parsed,
        runs: Array.isArray(parsed.runs) ? parsed.runs : [],
        places: Array.isArray(parsed.places) ? parsed.places : [],
        rain: Array.isArray(parsed.rain) ? parsed.rain : [],
        settings: parsed.settings ?? {},
        settingStamps: parsed.settingStamps ?? {},
        since: { ...zeroCursors(), ...(parsed.since ?? {}) },
        dirty: { ...emptyDirty(), ...(parsed.dirty ?? {}) },
      };
    } catch {
      this.state = emptyState();
    }
  }

  persist(): void {
    try {
      localStorage.setItem(STATE_KEY, JSON.stringify(this.state));
    } catch {
      /* storage full or blocked: the server still holds the data */
    }
  }

  subscribe(fn: () => void): () => void {
    this.subs.add(fn);
    return () => this.subs.delete(fn);
  }

  emit(): void {
    this.persist();
    for (const fn of this.subs) fn();
  }

  private dirty(table: "runs" | "places" | "rain" | "settings", id: string): void {
    const list = this.state.dirty[table];
    if (!list.includes(id)) list.push(id);
  }

  runs(): Run[] {
    return liveRuns(this.state.runs);
  }

  rain(): RainCheck[] {
    return liveRain(this.state.rain);
  }

  places(): Place[] {
    return this.state.places.filter((p) => !p.deleted);
  }

  placeMap(): Map<string, Place> {
    const map = new Map<string, Place>();
    for (const p of this.places()) map.set(p.id, p);
    return map;
  }

  setting(key: string, fallback: string): string {
    const v = this.state.settings[key];
    return v === undefined ? fallback : v;
  }

  goalMinutes(): number {
    const raw = this.setting("goal_minutes", "150");
    const n = parseInt(raw, 10);
    return /^\d+$/.test(raw) && Number.isFinite(n) && n >= 60 && n <= 600 ? n : 150;
  }

  addRun(input: { date: string; minutes: number; km: number | null; placeId: string; note?: string }): Run {
    const now = Date.now();
    const run: Run = {
      id: crypto.randomUUID(),
      date: input.date,
      minutes: Math.round(input.minutes),
      km: input.km,
      placeId: input.placeId,
      note: input.note ?? "",
      deleted: 0,
      createdAt: now,
      updatedAt: now,
    };
    this.state.runs.push(run);
    this.dirty("runs", run.id);
    this.rememberDefaults(run);
    this.emit();
    return run;
  }

  updateRun(id: string, patch: { date: string; minutes: number; km: number | null; placeId: string; note?: string }): void {
    const run = this.state.runs.find((r) => r.id === id && !r.deleted);
    if (!run) return;
    run.date = patch.date;
    run.minutes = Math.round(patch.minutes);
    run.km = patch.km;
    run.placeId = patch.placeId;
    if (patch.note !== undefined) run.note = patch.note;
    run.updatedAt = nextStamp(run.updatedAt);
    this.dirty("runs", run.id);
    this.rememberDefaults(run);
    this.emit();
  }

  deleteRun(id: string): void {
    const run = this.state.runs.find((r) => r.id === id && !r.deleted);
    if (!run) return;
    run.deleted = 1;
    run.updatedAt = nextStamp(run.updatedAt);
    this.dirty("runs", run.id);
    this.emit();
  }

  restoreRun(id: string): void {
    const run = this.state.runs.find((r) => r.id === id && r.deleted);
    if (!run) return;
    run.deleted = 0;
    run.updatedAt = nextStamp(run.updatedAt);
    this.dirty("runs", id);
    this.emit();
  }

  setRain(date: string, on: boolean): void {
    const existing = this.state.rain.find((r) => r.date === date);
    const now = Date.now();
    if (existing) {
      if ((existing.deleted === 0) === on) return;
      existing.deleted = on ? 0 : 1;
      existing.updatedAt = nextStamp(existing.updatedAt);
      this.dirty("rain", date);
      this.emit();
      return;
    }
    if (!on) return;
    const row: RainCheck = { date, reason: "", deleted: 0, createdAt: now, updatedAt: now };
    this.state.rain.push(row);
    this.dirty("rain", date);
    this.emit();
  }

  hasRain(date: string): boolean {
    return this.state.rain.some((r) => r.date === date && !r.deleted);
  }

  addPlace(countryRaw: string, cityRaw: string): { place?: Place; error?: string } {
    const country = normalizePlaceName(countryRaw);
    const city = normalizePlaceName(cityRaw);
    if (!country || !city) return { error: "Country and city are both needed." };
    const id = placeIdFor(country, city);
    const existing = this.state.places.find((p) => p.id === id);
    const now = Date.now();
    if (existing && !existing.deleted) return { place: existing };
    if (existing) {
      existing.deleted = 0;
      existing.country = country;
      existing.city = city;
      existing.updatedAt = nextStamp(existing.updatedAt);
      this.dirty("places", id);
      this.emit();
      return { place: existing };
    }
    const place: Place = { id, country, city, deleted: 0, createdAt: now, updatedAt: now };
    this.state.places.push(place);
    this.dirty("places", id);
    this.emit();
    return { place };
  }

  removePlace(id: string): boolean {
    const place = this.state.places.find((p) => p.id === id && !p.deleted);
    if (!place) return false;
    if ((placeUsage(this.state.runs).get(id)?.runs ?? 0) > 0) return false;
    place.deleted = 1;
    place.updatedAt = nextStamp(place.updatedAt);
    this.dirty("places", id);
    this.emit();
    return true;
  }

  setSetting(key: string, value: string, emit = false): void {
    if (this.state.settings[key] === value) return;
    this.state.settings[key] = value;
    this.state.settingStamps[key] = nextStamp(this.state.settingStamps[key] ?? 0);
    this.dirty("settings", key);
    if (emit) this.emit();
  }

  private rememberDefaults(run: Run): void {
    this.setSetting("last_place_id", run.placeId);
    this.setSetting("last_minutes", String(run.minutes));
  }

  /**
   * The minutes and place a quick bank would use right now, or null when no place exists yet.
   * Falls back to the most recent run when the stored defaults are missing (fresh device).
   */
  quickBankPreview(): { minutes: number; placeId: string } | null {
    const placeMap = this.placeMap();
    const runs = this.runs()
      .slice()
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
    const lastRun = runs[0];
    const storedPlace = this.setting("last_place_id", "");
    const placeId = placeMap.has(storedPlace)
      ? storedPlace
      : lastRun && placeMap.has(lastRun.placeId)
        ? lastRun.placeId
        : (this.places()[0]?.id ?? "");
    if (!placeId) return null;
    const raw = this.setting("last_minutes", "");
    const parsed = parseInt(raw, 10);
    const minutes =
      /^\d{1,4}$/.test(raw) && Number.isFinite(parsed) && parsed >= 1 && parsed <= 1440
        ? parsed
        : lastRun
          ? lastRun.minutes
          : 35;
    return { minutes, placeId };
  }

  /** One-tap bank for a day: last minutes, last place, no distance. */
  quickBank(date: string): Run | null {
    const preview = this.quickBankPreview();
    if (!preview) return null;
    return this.addRun({ date, minutes: preview.minutes, km: null, placeId: preview.placeId, note: "" });
  }

  quickChips(): number[] {
    return parseQuickChips(this.state.settings["quick_chips"]);
  }

  /**
   * Merges rows from an imported export with last-write-wins per key, the same rule sync uses.
   * Accepted rows are marked dirty so the next sync pushes them. Settings only fill keys that
   * are missing locally.
   */
  importData(payload: Pick<ImportPayload, "runs" | "places" | "rain" | "settings">): { runs: number; places: number; rain: number; settings: number } {
    const counts = { runs: 0, places: 0, rain: 0, settings: 0 };
    const merge = <T extends { updatedAt: number }>(
      table: "runs" | "places" | "rain",
      target: T[],
      incoming: T[],
      keyOf: (row: T) => string,
    ): void => {
      const position = new Map<string, number>();
      target.forEach((row, i) => position.set(keyOf(row), i));
      for (const row of incoming) {
        const key = keyOf(row);
        const index = position.get(key);
        if (index !== undefined) {
          const current = target[index];
          if (current.updatedAt > row.updatedAt) continue;
          if (JSON.stringify(current) === JSON.stringify(row)) continue;
          target[index] = row;
        } else {
          position.set(key, target.length);
          target.push(row);
        }
        this.dirty(table, key);
        counts[table] += 1;
      }
    };
    merge("runs", this.state.runs, payload.runs, (r) => r.id);
    merge("places", this.state.places, payload.places, (p) => p.id);
    merge("rain", this.state.rain, payload.rain, (r) => r.date);
    for (const setting of payload.settings) {
      if (setting.key in this.state.settings) continue;
      this.state.settings[setting.key] = setting.value;
      // an imported value is a guess from an old file: keep the stamp minimal so any real
      // remote or local edit wins over it
      this.state.settingStamps[setting.key] = 1;
      this.dirty("settings", setting.key);
      counts.settings += 1;
    }
    this.emit();
    return counts;
  }

  /** Replace the whole state (used after a sync response) and notify. */
  replace(next: LocalState): void {
    this.state = next;
    this.emit();
  }

  exportJson(): string {
    return JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        runs: this.state.runs,
        places: this.state.places,
        rain: this.state.rain,
        settings: this.state.settings,
      },
      null,
      2,
    );
  }
}

export function getAuthKey(): string | null {
  try {
    const v = localStorage.getItem(KEY_KEY);
    return v && v.length >= 16 ? v : null;
  } catch {
    return null;
  }
}

/** IndexedDB holds a second copy of the key: if iOS ever clears localStorage the key survives. */
function openVault(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    if (typeof indexedDB === "undefined") {
      resolve(null);
      return;
    }
    try {
      const request = indexedDB.open(IDB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(IDB_STORE)) request.result.createObjectStore(IDB_STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
      request.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function vaultGet(key: string): Promise<string | null> {
  const db = await openVault();
  if (!db) return null;
  try {
    return await new Promise<string | null>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, "readonly");
        const req = tx.objectStore(IDB_STORE).get(key);
        req.onsuccess = () => resolve(typeof req.result === "string" ? req.result : null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  } finally {
    db.close();
  }
}

async function vaultPut(key: string, value: string): Promise<void> {
  const db = await openVault();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).put(value, key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
      } catch {
        resolve();
      }
    });
  } finally {
    db.close();
  }
}

async function vaultDelete(key: string): Promise<void> {
  const db = await openVault();
  if (!db) return;
  try {
    await new Promise<void>((resolve) => {
      const done = (): void => resolve();
      try {
        const tx = db.transaction(IDB_STORE, "readwrite");
        tx.objectStore(IDB_STORE).delete(key);
        tx.oncomplete = done;
        tx.onerror = done;
        tx.onabort = done;
      } catch {
        done();
      }
    });
  } finally {
    db.close();
  }
}

/** Ask the browser to keep this origin's storage without evicting it. */
export async function requestPersistence(): Promise<boolean> {
  try {
    const storage = navigator.storage;
    if (!storage) return false;
    const already = storage.persisted ? await storage.persisted() : false;
    const granted = already || (storage.persist ? await storage.persist() : false);
    localStorage.setItem(PERSIST_KEY, granted ? "1" : "0");
    return granted;
  } catch {
    return false;
  }
}

export function storageIsPersistent(): boolean {
  try {
    return localStorage.getItem(PERSIST_KEY) === "1";
  } catch {
    return false;
  }
}

export function setAuthKey(key: string): void {
  localStorage.setItem(KEY_KEY, key);
  void vaultPut(IDB_KEY, key);
}

/**
 * Removes the stored key. The IndexedDB mirror goes first so no window exists in which the key is
 * gone from localStorage but still recoverable from the mirror.
 */
export async function clearAuthKeyAndVault(): Promise<void> {
  await vaultDelete(IDB_KEY);
  localStorage.removeItem(KEY_KEY);
}

/**
 * Returns true when a key is available. Restores it from the IndexedDB mirror when
 * localStorage lost it, and asks for persistent storage on the way.
 */
export async function recoverAuthKey(): Promise<boolean> {
  if (getAuthKey()) {
    void requestPersistence();
    return true;
  }
  const backup = await vaultGet(IDB_KEY);
  if (backup && backup.length >= 16) {
    localStorage.setItem(KEY_KEY, backup);
    void requestPersistence();
    return true;
  }
  return false;
}

export function clearLocalData(): void {
  localStorage.removeItem(STATE_KEY);
  localStorage.removeItem(SEEN_KEY);
}

export function loadSeenBadges(): string[] {
  try {
    const raw = localStorage.getItem(SEEN_KEY);
    const arr = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(arr) ? arr.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveSeenBadges(ids: string[]): void {
  try {
    localStorage.setItem(SEEN_KEY, JSON.stringify(ids.slice(-200)));
  } catch {
    /* ignore */
  }
}

export type Derived = ReturnType<typeof derive>;

export function derive(store: Store, today: string) {
  const runs = store.runs();
  const rain = store.rain();
  const places = store.places();
  const index = buildDayIndex(runs, rain);
  const start = accountStart(runs, rain);
  const streak = computeStreak(index, today, start);
  const week = weekSummary(index, today, today, store.goalMinutes());
  const total = totals(runs);
  const perfectWeekStarts = perfectWeeks(index, today, start);
  const pb = personalBests(runs);
  const badges = computeBadges(runs, places, rain, today);
  return { runs, rain, places, index, start, streak, week, total, pb, perfectWeekStarts, badges, today };
}

export function todayKey(): string {
  return localDateOf(new Date());
}

export function currentMonth(): string {
  return monthKey(todayKey());
}
