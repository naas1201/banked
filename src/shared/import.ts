import type { Place, RainCheck, Run, Setting, Site } from "./types.ts";
import { LIMITS, cleanPlace, cleanRain, cleanRun, cleanSetting, cleanSite } from "./validate.ts";

/**
 * A file is imported in full into the local store and every accepted row is pushed by the next
 * sync, and one sync push carries at most LIMITS.push per table and LIMITS.totalRows in total.
 * So an import is capped at exactly one push: anything bigger would sit dirty forever because
 * the Worker refuses an oversized push.
 */
export const IMPORT_MAX_ROWS = LIMITS.totalRows;

/** Imported rows dated in the future are refused (clock or hand-edited files). */
const FUTURE_SKEW_MS = 86_400_000;

export type ImportPayload = {
  runs: Run[];
  places: Place[];
  sites: Site[];
  rain: RainCheck[];
  settings: Setting[];
  skipped: number;
};

export type ImportResult = { ok: true; payload: ImportPayload } | { ok: false; error: string };

const NOT_EXPORT = "That file is not a Banked export.";

/**
 * Reads a file written by `Store.exportJson()`. Every row goes through the same validators the
 * Worker uses; rows that fail are skipped and counted, never stored. Settings are exported as a
 * `key -> value` map, so they are accepted in that shape as well as an array of Setting rows.
 */
export const IMPORT_MAX_CHARS = 2_000_000;

export function parseImport(text: string, today: string): ImportResult {
  if (text.length > IMPORT_MAX_CHARS) return { ok: false, error: "That file is too large to import." };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file is not valid JSON." };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: NOT_EXPORT };
  const obj = raw as Record<string, unknown>;
  if (!["runs", "places", "sites", "rain", "settings"].some((k) => obj[k] !== undefined)) {
    return { ok: false, error: NOT_EXPORT };
  }
  const list = (value: unknown): unknown[] | null => {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : null;
  };
  const runsRaw = list(obj.runs);
  const placesRaw = list(obj.places);
  const sitesRaw = list(obj.sites);
  const rainRaw = list(obj.rain);
  if (!runsRaw || !placesRaw || !sitesRaw || !rainRaw) return { ok: false, error: NOT_EXPORT };

  let settingsRaw: unknown[] = [];
  const settingsValue = obj.settings;
  if (settingsValue !== undefined && settingsValue !== null) {
    if (Array.isArray(settingsValue)) {
      settingsRaw = settingsValue;
    } else if (typeof settingsValue === "object") {
      for (const [key, value] of Object.entries(settingsValue as Record<string, unknown>)) {
        settingsRaw.push({ key, value, updatedAt: 1 });
      }
    } else {
      return { ok: false, error: NOT_EXPORT };
    }
  }

  const total = runsRaw.length + placesRaw.length + sitesRaw.length + rainRaw.length + settingsRaw.length;
  if (
    total > LIMITS.totalRows ||
    runsRaw.length > LIMITS.push.runs ||
    placesRaw.length > LIMITS.push.places ||
    sitesRaw.length > LIMITS.push.sites ||
    rainRaw.length > LIMITS.push.rain ||
    settingsRaw.length > LIMITS.push.settings
  ) {
    return { ok: false, error: "That file is too large to import." };
  }

  const cutoff = Date.now() + FUTURE_SKEW_MS;
  const plausible = (row: { createdAt: number; updatedAt: number }): boolean =>
    row.createdAt <= cutoff && row.updatedAt <= cutoff;

  let skipped = 0;
  const runs: Run[] = [];
  for (const row of runsRaw) {
    const clean = cleanRun(row);
    if (clean && clean.date <= today && plausible(clean)) runs.push(clean);
    else skipped += 1;
  }
  const places: Place[] = [];
  for (const row of placesRaw) {
    const clean = cleanPlace(row);
    if (clean && plausible(clean)) places.push(clean);
    else skipped += 1;
  }
  const sites: Site[] = [];
  for (const row of sitesRaw) {
    const clean = cleanSite(row);
    if (clean && plausible(clean)) sites.push(clean);
    else skipped += 1;
  }
  const rain: RainCheck[] = [];
  for (const row of rainRaw) {
    const clean = cleanRain(row, today);
    if (clean && plausible(clean)) rain.push(clean);
    else skipped += 1;
  }
  const settings: Setting[] = [];
  for (const row of settingsRaw) {
    const clean = cleanSetting(row);
    if (clean) settings.push(clean);
    else skipped += 1;
  }
  return { ok: true, payload: { runs, places, sites, rain, settings, skipped } };
}
