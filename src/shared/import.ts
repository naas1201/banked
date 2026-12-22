import type { Place, RainCheck, Run, Setting } from "./types.ts";
import { cleanPlace, cleanRain, cleanRun, cleanSetting } from "./validate.ts";

/** Hard cap on rows read from one import file. */
export const IMPORT_MAX_ROWS = 20000;

export type ImportPayload = {
  runs: Run[];
  places: Place[];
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
  if (!["runs", "places", "rain", "settings"].some((k) => obj[k] !== undefined)) {
    return { ok: false, error: NOT_EXPORT };
  }
  const list = (value: unknown): unknown[] | null => {
    if (value === undefined || value === null) return [];
    return Array.isArray(value) ? value : null;
  };
  const runsRaw = list(obj.runs);
  const placesRaw = list(obj.places);
  const rainRaw = list(obj.rain);
  if (!runsRaw || !placesRaw || !rainRaw) return { ok: false, error: NOT_EXPORT };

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

  const total = runsRaw.length + placesRaw.length + rainRaw.length + settingsRaw.length;
  if (total > IMPORT_MAX_ROWS) return { ok: false, error: "That file is too large to import." };

  let skipped = 0;
  const runs: Run[] = [];
  for (const row of runsRaw) {
    const clean = cleanRun(row);
    if (clean) runs.push(clean);
    else skipped += 1;
  }
  const places: Place[] = [];
  for (const row of placesRaw) {
    const clean = cleanPlace(row);
    if (clean) places.push(clean);
    else skipped += 1;
  }
  const rain: RainCheck[] = [];
  for (const row of rainRaw) {
    const clean = cleanRain(row, today);
    if (clean) rain.push(clean);
    else skipped += 1;
  }
  const settings: Setting[] = [];
  for (const row of settingsRaw) {
    const clean = cleanSetting(row);
    if (clean) settings.push(clean);
    else skipped += 1;
  }
  return { ok: true, payload: { runs, places, rain, settings, skipped } };
}
