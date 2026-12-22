import type { Place, RainCheck, Run } from "./types.ts";
import { addDays, monthKey, weekday } from "./dates.ts";
import { SEASON_THRESHOLD } from "./badges.ts";
import { accountStart, buildDayIndex, perfectWeeks } from "./stats.ts";

export type YearbookEntry = {
  year: number;
  runs: number;
  minutes: number;
  km: number;
  perfectWeeks: number;
  countries: number;
  cities: number;
  activeMonths: number;
  bestMonth: string | null;
  bestMonthMinutes: number;
  longestStreak: number;
  seasonEarned: boolean;
  firstDate: string;
  lastDate: string;
};

/** One entry per calendar year with at least one live run, newest first. */
export function yearbooks(runs: Run[], places: Place[], rain: RainCheck[], today: string): YearbookEntry[] {
  const live = runs.filter((r) => !r.deleted);
  const byId = new Map<string, Place>();
  for (const p of places) if (!p.deleted) byId.set(p.id, p);
  const start = accountStart(runs, rain);
  const idx = buildDayIndex(runs, rain);
  const weeks = start ? perfectWeeks(idx, today, start) : [];
  const years = [...new Set(live.map((r) => parseInt(r.date.slice(0, 4), 10)))].sort((a, b) => b - a);
  return years.map((year) => {
    const prefix = `${year}-`;
    const inYear = live.filter((r) => r.date.startsWith(prefix));
    let minutes = 0;
    let km = 0;
    let firstDate = "";
    let lastDate = "";
    const placeIds = new Set<string>();
    const countries = new Set<string>();
    const months = new Map<string, number>();
    for (const r of inYear) {
      minutes += r.minutes;
      if (r.km !== null) km += r.km;
      placeIds.add(r.placeId);
      const place = byId.get(r.placeId);
      if (place) countries.add(place.country);
      const key = monthKey(r.date);
      months.set(key, (months.get(key) ?? 0) + r.minutes);
      if (!firstDate || r.date < firstDate) firstDate = r.date;
      if (r.date > lastDate) lastDate = r.date;
    }
    let bestMonth: string | null = null;
    let bestMonthMinutes = 0;
    for (const key of [...months.keys()].sort()) {
      const value = months.get(key)!;
      if (value > bestMonthMinutes) {
        bestMonth = key;
        bestMonthMinutes = value;
      }
    }
    let current = 0;
    let longest = 0;
    const yearStart = `${prefix}01-01`;
    const yearEnd = `${prefix}12-31`;
    const end = yearEnd < today ? yearEnd : today;
    for (let d = yearStart; d <= end; d = addDays(d, 1)) {
      if (weekday(d) > 5) continue;
      const info = idx.get(d);
      const kept = !!info && (info.runs > 0 || info.rain);
      if (kept) {
        current += 1;
        if (current > longest) longest = current;
      } else if (d !== today) {
        current = 0;
      }
    }
    const perfectInYear = weeks.filter((mon) => addDays(mon, 4).startsWith(prefix)).length;
    return {
      year,
      runs: inYear.length,
      minutes,
      km: Math.round(km * 100) / 100,
      perfectWeeks: perfectInYear,
      countries: countries.size,
      cities: placeIds.size,
      activeMonths: months.size,
      bestMonth,
      bestMonthMinutes,
      longestStreak: longest,
      seasonEarned: inYear.length >= SEASON_THRESHOLD,
      firstDate,
      lastDate,
    };
  });
}
