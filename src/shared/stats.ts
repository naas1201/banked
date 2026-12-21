import type { Place, RainCheck, Run } from "./types.ts";
import { addDays, daysInMonth, monthKey, monthStart, weekStart, weekday } from "./dates.ts";

export type DayInfo = { minutes: number; runs: number; km: number; rain: boolean };
export type DayIndex = Map<string, DayInfo>;
export type DotState = "run" | "rain" | "none" | "future";

export function liveRuns(runs: Run[]): Run[] {
  return runs.filter((r) => !r.deleted);
}

export function liveRain(rain: RainCheck[]): RainCheck[] {
  return rain.filter((r) => !r.deleted);
}

export function buildDayIndex(runs: Run[], rain: RainCheck[]): DayIndex {
  const idx: DayIndex = new Map();
  const entry = (d: string): DayInfo => {
    let e = idx.get(d);
    if (!e) {
      e = { minutes: 0, runs: 0, km: 0, rain: false };
      idx.set(d, e);
    }
    return e;
  };
  for (const r of runs) {
    if (r.deleted) continue;
    const e = entry(r.date);
    e.minutes += r.minutes;
    e.runs += 1;
    if (r.km !== null) e.km += r.km;
  }
  for (const r of rain) {
    if (r.deleted) continue;
    entry(r.date).rain = true;
  }
  return idx;
}

/** Earliest day the account cares about: the first run or rain check ever logged. */
export function accountStart(runs: Run[], rain: RainCheck[]): string | null {
  let min: string | null = null;
  for (const r of runs) if (!r.deleted && (min === null || r.date < min)) min = r.date;
  for (const r of rain) if (!r.deleted && (min === null || r.date < min)) min = r.date;
  return min;
}

const keptOn = (idx: DayIndex, d: string): boolean => {
  const info = idx.get(d);
  return !!info && (info.runs > 0 || info.rain);
};

export type Streak = { current: number; longest: number; currentRain: number; longestRain: number };

/**
 * Scheduled days are Monday..Friday. A scheduled day that has a run or a rain check is
 * "kept". Today, if scheduled and still empty, is open (it neither breaks nor extends).
 * Weekends are never scheduled, so Friday leads straight into Monday.
 */
export function computeStreak(idx: DayIndex, today: string, start: string | null): Streak {
  if (!start || start > today) return { current: 0, longest: 0, currentRain: 0, longestRain: 0 };
  const dates: string[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) if (weekday(d) <= 5) dates.push(d);
  if (dates.length && dates[dates.length - 1] === today && !keptOn(idx, today)) dates.pop();

  let longest = 0;
  let longestRain = 0;
  let run = 0;
  let runRain = 0;
  for (const d of dates) {
    if (keptOn(idx, d)) {
      run += 1;
      if (idx.get(d)!.rain) runRain += 1;
      if (run > longest) longest = run;
      if (runRain > longestRain) longestRain = runRain;
    } else {
      run = 0;
      runRain = 0;
    }
  }
  return { current: run, longest, currentRain: runRain, longestRain };
}

export type WeekSummary = {
  weekStart: string;
  minutes: number;
  runs: number;
  kept: number;
  dots: DotState[];
  percent: number;
};

export function weekSummary(idx: DayIndex, date: string, today: string, goalMinutes: number): WeekSummary {
  const mon = weekStart(date);
  let minutes = 0;
  let runs = 0;
  let kept = 0;
  const dots: DotState[] = [];
  for (let i = 0; i < 5; i++) {
    const d = addDays(mon, i);
    const info = idx.get(d);
    if (info && info.runs > 0) {
      minutes += info.minutes;
      runs += info.runs;
      kept += 1;
      dots.push("run");
    } else if (info && info.rain) {
      kept += 1;
      dots.push("rain");
    } else {
      dots.push(d > today ? "future" : "none");
    }
  }
  const percent = goalMinutes > 0 ? Math.min(100, Math.round((minutes / goalMinutes) * 100)) : 0;
  return { weekStart: mon, minutes, runs, kept, dots, percent };
}

/** Completed Mon-Fri weeks where all five scheduled days were kept. */
export function perfectWeeks(idx: DayIndex, today: string, start: string | null): string[] {
  const out: string[] = [];
  if (!start || start > today) return out;
  for (let mon = weekStart(start); mon <= today; mon = addDays(mon, 7)) {
    const days = [0, 1, 2, 3, 4].map((i) => addDays(mon, i));
    if (days[0] < start) continue;
    if (days[4] > today) break;
    if (days.every((d) => keptOn(idx, d))) out.push(mon);
  }
  return out;
}

export type Totals = { runs: number; minutes: number; km: number; kmRuns: number };

export function totals(runs: Run[]): Totals {
  let t: Totals = { runs: 0, minutes: 0, km: 0, kmRuns: 0 };
  for (const r of runs) {
    if (r.deleted) continue;
    t.runs += 1;
    t.minutes += r.minutes;
    if (r.km !== null) {
      t.km += r.km;
      t.kmRuns += 1;
    }
  }
  t.km = Math.round(t.km * 100) / 100;
  return t;
}

export type MonthSummary = { key: string; runs: number; minutes: number; km: number };

export function monthSummary(runs: Run[], key: string): MonthSummary {
  const out: MonthSummary = { key, runs: 0, minutes: 0, km: 0 };
  for (const r of runs) {
    if (r.deleted || monthKey(r.date) !== key) continue;
    out.runs += 1;
    out.minutes += r.minutes;
    if (r.km !== null) out.km += r.km;
  }
  out.km = Math.round(out.km * 100) / 100;
  return out;
}

/** Minutes per month of a calendar year (index 0 = January). */
export function monthlyMinutes(runs: Run[], year: number): number[] {
  const out = new Array<number>(12).fill(0);
  const prefix = `${year}-`;
  for (const r of runs) {
    if (r.deleted || !r.date.startsWith(prefix)) continue;
    out[parseInt(r.date.slice(5, 7), 10) - 1] += r.minutes;
  }
  return out;
}

export type PersonalBests = {
  longestRun: number;
  bestWeek: number;
  bestMonth: number;
  mostRunsInMonth: number;
};

export function personalBests(runs: Run[]): PersonalBests {
  const weeks = new Map<string, number>();
  const months = new Map<string, { min: number; runs: number }>();
  let longestRun = 0;
  for (const r of runs) {
    if (r.deleted) continue;
    if (r.minutes > longestRun) longestRun = r.minutes;
    const w = weekStart(r.date);
    weeks.set(w, (weeks.get(w) ?? 0) + r.minutes);
    const m = monthKey(r.date);
    const cur = months.get(m) ?? { min: 0, runs: 0 };
    cur.min += r.minutes;
    cur.runs += 1;
    months.set(m, cur);
  }
  let bestWeek = 0;
  for (const v of weeks.values()) if (v > bestWeek) bestWeek = v;
  let bestMonth = 0;
  let mostRunsInMonth = 0;
  for (const v of months.values()) {
    if (v.min > bestMonth) bestMonth = v.min;
    if (v.runs > mostRunsInMonth) mostRunsInMonth = v.runs;
  }
  return { longestRun, bestWeek, bestMonth, mostRunsInMonth };
}

/** Median minutes per km over measured runs; null until at least 3 samples exist. */
export function medianPace(runs: Run[]): number | null {
  const paces: number[] = [];
  for (const r of runs) {
    if (r.deleted || r.km === null || r.km <= 0 || r.minutes <= 0) continue;
    paces.push(r.minutes / r.km);
  }
  if (paces.length < 3) return null;
  paces.sort((a, b) => a - b);
  const mid = Math.floor(paces.length / 2);
  return paces.length % 2 === 1 ? paces[mid] : (paces[mid - 1] + paces[mid]) / 2;
}

export function estimateKm(minutes: number, pace: number | null): number | null {
  if (pace === null || pace <= 0) return null;
  return Math.round((minutes / pace) * 10) / 10;
}

export function distinctCountries(runs: Run[], places: Place[]): string[] {
  const byId = new Map<string, string>();
  for (const p of places) if (!p.deleted) byId.set(p.id, p.country);
  const set = new Set<string>();
  for (const r of runs) {
    if (r.deleted) continue;
    const c = byId.get(r.placeId);
    if (c) set.add(c);
  }
  return [...set].sort();
}

export function placeUsage(runs: Run[]): Map<string, { runs: number; minutes: number }> {
  const out = new Map<string, { runs: number; minutes: number }>();
  for (const r of runs) {
    if (r.deleted) continue;
    const cur = out.get(r.placeId) ?? { runs: 0, minutes: 0 };
    cur.runs += 1;
    cur.minutes += r.minutes;
    out.set(r.placeId, cur);
  }
  return out;
}

export function formatDuration(minutes: number): string {
  const m = Math.round(minutes);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (h === 0) return `${rest}m`;
  return `${h}h ${String(rest).padStart(2, "0")}m`;
}
