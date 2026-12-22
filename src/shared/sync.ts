import type { ChangeSet, Cursors, LocalState, SyncResponse } from "./types.ts";
import { emptyChangeSet } from "./types.ts";

export function collectChanges(state: LocalState): ChangeSet {
  const out = emptyChangeSet();
  for (const id of state.dirty.runs) {
    const row = state.runs.find((r) => r.id === id);
    if (row) out.runs.push(row);
  }
  for (const id of state.dirty.places) {
    const row = state.places.find((p) => p.id === id);
    if (row) out.places.push(row);
  }
  for (const id of state.dirty.sites) {
    const row = state.sites.find((s) => s.id === id);
    if (row) out.sites.push(row);
  }
  for (const date of state.dirty.rain) {
    const row = state.rain.find((r) => r.date === date);
    if (row) out.rain.push(row);
  }
  for (const key of state.dirty.settings) {
    const stamp = state.settingStamps[key] ?? Date.now();
    if (key in state.settings) out.settings.push({ key, value: state.settings[key], updatedAt: stamp });
  }
  return out;
}

export function hasPendingChanges(state: LocalState): boolean {
  const d = state.dirty;
  return d.runs.length + d.places.length + d.sites.length + d.rain.length + d.settings.length > 0;
}

/** Last write wins per key; a local row newer than the incoming one is kept and stays dirty. */
export function mergeTable<T extends { updatedAt: number }>(
  local: T[],
  incoming: T[],
  keyOf: (row: T) => string,
  dirty: string[],
): { rows: T[]; dirty: string[] } {
  const byKey = new Map<string, T>();
  for (const row of local) byKey.set(keyOf(row), row);
  const dirtySet = new Set(dirty);
  for (const row of incoming) {
    const key = keyOf(row);
    const current = byKey.get(key);
    if (current && current.updatedAt > row.updatedAt) continue;
    byKey.set(key, row);
    dirtySet.delete(key);
  }
  return { rows: [...byKey.values()], dirty: [...dirtySet] };
}

export function applyServerResponse(state: LocalState, resp: SyncResponse): LocalState {
  const runs = mergeTable(state.runs, resp.changes.runs, (r) => r.id, state.dirty.runs);
  const places = mergeTable(state.places, resp.changes.places, (p) => p.id, state.dirty.places);
  const sites = mergeTable(state.sites, resp.changes.sites, (s) => s.id, state.dirty.sites);
  const rain = mergeTable(state.rain, resp.changes.rain, (r) => r.date, state.dirty.rain);

  const settings = { ...state.settings };
  const settingStamps = { ...state.settingStamps };
  const dirtySettings = new Set(state.dirty.settings);
  for (const s of resp.changes.settings) {
    const stamp = settingStamps[s.key] ?? 0;
    if (stamp > s.updatedAt) continue;
    settings[s.key] = s.value;
    settingStamps[s.key] = s.updatedAt;
    dirtySettings.delete(s.key);
  }

  const since: Cursors = {
    runs: Math.max(state.since.runs, resp.since.runs),
    places: Math.max(state.since.places, resp.since.places),
    sites: Math.max(state.since.sites, resp.since.sites),
    rain: Math.max(state.since.rain, resp.since.rain),
    settings: Math.max(state.since.settings, resp.since.settings),
  };

  return {
    ...state,
    runs: runs.rows,
    places: places.rows,
    sites: sites.rows,
    rain: rain.rows,
    settings,
    settingStamps,
    since,
    lastSyncAt: resp.serverTime,
    dirty: {
      runs: runs.dirty,
      places: places.dirty,
      sites: sites.dirty,
      rain: rain.dirty,
      settings: [...dirtySettings],
    },
  };
}
