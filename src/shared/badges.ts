import type { Place, RainCheck, Run, Site } from "./types.ts";
import { addDays, diffDays, weekStart, weekday } from "./dates.ts";
import { accountStart, buildDayIndex, perfectWeeks } from "./stats.ts";

export type Metrics = {
  runs: number;
  minutes: number;
  km: number;
  perfectWeeks: number;
  countries: number;
  streak: number;
  comebacks: number;
  rainChecks: number;
  weekendRuns: number;
  longestRun: number;
  longestKm: number;
  sites: number;
};
export type Milestone = { date: string; metrics: Metrics };

/** Material ladder for career tiers: 1 bronze ... 6 coral. */
export const MATERIAL_COUNT = 6;
export function materialOfTier(index: number): number {
  return Math.max(1, Math.min(MATERIAL_COUNT, index + 1));
}

function zeroMetrics(): Metrics {
  return { runs: 0, minutes: 0, km: 0, perfectWeeks: 0, countries: 0, streak: 0, comebacks: 0, rainChecks: 0, weekendRuns: 0, longestRun: 0, longestKm: 0, sites: 0 };
}

export type Tier = { threshold: number; title: string };
export type FamilyDef = {
  key: string;
  title: string;
  blurb: string;
  unit: string;
  glyph: string;
  metric: keyof Metrics;
  tiers: Tier[];
};

/** A season is a calendar year with at least this many runs. It never expires, so the
 * shelf keeps one medallion per year for as long as the habit lasts. */
export const SEASON_THRESHOLD = 150;

export const FAMILIES: FamilyDef[] = [
  {
    key: "runs",
    title: "Runs",
    blurb: "Every logged run counts, watch or no watch.",
    unit: "runs",
    glyph: "bolt",
    metric: "runs",
    tiers: [
      { threshold: 1, title: "First Step" },
      { threshold: 25, title: "Twenty Five" },
      { threshold: 100, title: "Century" },
      { threshold: 250, title: "Two Fifty" },
      { threshold: 500, title: "Five Hundred" },
      { threshold: 1000, title: "Thousand Club" },
    ],
  },
  {
    key: "time",
    title: "Time banked",
    blurb: "Minutes on your feet, added up forever.",
    unit: "min",
    glyph: "time",
    metric: "minutes",
    tiers: [
      { threshold: 300, title: "Five Hours" },
      { threshold: 720, title: "Half a Day" },
      { threshold: 1440, title: "One Full Day" },
      { threshold: 4320, title: "Three Days" },
      { threshold: 10080, title: "One Whole Week" },
      { threshold: 43200, title: "Thirty Days" },
    ],
  },
  {
    key: "km",
    title: "Measured km",
    blurb: "Only distances you actually measured. Nothing estimated.",
    unit: "km",
    glyph: "pin",
    metric: "km",
    tiers: [
      { threshold: 10, title: "First 10K" },
      { threshold: 42.2, title: "Marathon Banked" },
      { threshold: 100, title: "Hundred K" },
      { threshold: 250, title: "Two Fifty K" },
      { threshold: 500, title: "Five Hundred K" },
      { threshold: 1000, title: "Thousand K" },
    ],
  },
  {
    key: "weeks",
    title: "Perfect weeks",
    blurb: "Five weekdays kept, Monday to Friday.",
    unit: "weeks",
    glyph: "week",
    metric: "perfectWeeks",
    tiers: [
      { threshold: 1, title: "Perfect Week" },
      { threshold: 4, title: "A Month of Them" },
      { threshold: 12, title: "A Perfect Quarter" },
      { threshold: 26, title: "Half a Perfect Year" },
      { threshold: 52, title: "A Perfect Year" },
      { threshold: 104, title: "Two Perfect Years" },
    ],
  },
  {
    key: "countries",
    title: "Countries",
    blurb: "Where the runs happened.",
    unit: "countries",
    glyph: "globe",
    metric: "countries",
    tiers: [
      { threshold: 2, title: "Two Countries" },
      { threshold: 3, title: "Three Countries" },
      { threshold: 5, title: "Five Countries" },
      { threshold: 10, title: "Ten Countries" },
    ],
  },
  {
    key: "streak",
    title: "Streak",
    blurb: "Weekdays kept in a row, rain checks included.",
    unit: "days",
    glyph: "flame",
    metric: "streak",
    tiers: [
      { threshold: 3, title: "Getting Warm" },
      { threshold: 7, title: "Seven Straight" },
      { threshold: 14, title: "Fortnight" },
      { threshold: 30, title: "Month of Momentum" },
      { threshold: 100, title: "Heat Wave" },
    ],
  },
  {
    key: "comebacks",
    title: "Comebacks",
    blurb: "A run after two weeks away.",
    unit: "times",
    glyph: "pulse",
    metric: "comebacks",
    tiers: [{ threshold: 1, title: "Comeback" }],
  },
  {
    key: "rain",
    title: "Rain checks",
    blurb: "Weekdays excused without breaking the streak.",
    unit: "checks",
    glyph: "drop",
    metric: "rainChecks",
    tiers: [
      { threshold: 1, title: "Rain Plan" },
      { threshold: 5, title: "Rain Proof" },
      { threshold: 20, title: "All-Weather Plan" },
    ],
  },
  {
    key: "weekend",
    title: "Weekends",
    blurb: "Free-day runs that still count.",
    unit: "runs",
    glyph: "calendar",
    metric: "weekendRuns",
    tiers: [
      { threshold: 5, title: "Weekender" },
      { threshold: 25, title: "Weekend Habit" },
      { threshold: 100, title: "Weekend Centurion" },
    ],
  },
  {
    key: "longest",
    title: "Longest run",
    blurb: "Your longest single run.",
    unit: "min",
    glyph: "time",
    metric: "longestRun",
    tiers: [
      { threshold: 45, title: "Long Haul" },
      { threshold: 60, title: "One Hour" },
      { threshold: 90, title: "Ninety" },
      { threshold: 120, title: "Two Hours" },
    ],
  },
  {
    key: "bigday",
    title: "Big days",
    blurb: "A single measured run at 10K, half or full marathon.",
    unit: "km",
    glyph: "route",
    metric: "longestKm",
    tiers: [
      { threshold: 10, title: "10K Day" },
      { threshold: 21.1, title: "Half Day" },
      { threshold: 42.2, title: "Marathon Day" },
    ],
  },
  {
    key: "sites",
    title: "Jogging sites",
    blurb: "Named parks, loops and routes you keep coming back to.",
    unit: "sites",
    glyph: "passport",
    metric: "sites",
    tiers: [
      { threshold: 1, title: "Local Loop" },
      { threshold: 3, title: "Three Sites" },
      { threshold: 5, title: "Five Sites" },
      { threshold: 10, title: "Ten Sites" },
    ],
  },
];

/**
 * Cumulative metrics over the days from the first activity to today. A milestone is emitted
 * whenever any metric changes, so the first milestone reaching a threshold is the day it was
 * earned. The streak metric is the best Mon-Fri kept streak up to that day (rain checks keep,
 * today stays open while empty).
 */
export function buildHistory(runs: Run[], places: Place[], rain: RainCheck[], today: string, sites: Site[] = []): Milestone[] {
  const start = accountStart(runs, rain);
  if (!start || start > today) return [];
  const byDate = new Map<string, Run[]>();
  for (const r of runs) {
    if (r.deleted) continue;
    const list = byDate.get(r.date);
    if (list) list.push(r);
    else byDate.set(r.date, [r]);
  }
  const country = new Map<string, string>();
  for (const p of places) if (!p.deleted) country.set(p.id, p.country);
  const rainDates = new Set<string>();
  for (const r of rain) if (!r.deleted) rainDates.add(r.date);
  const perfect = new Set(perfectWeeks(buildDayIndex(runs, rain), today, start));
  const seenCountries = new Set<string>();
  const sitePlace = new Map<string, string>();
  for (const s of sites) if (!s.deleted) sitePlace.set(s.id, s.placeId);
  const seenSites = new Set<string>();
  const m = zeroMetrics();
  let lastRunDate: string | null = null;
  let currentStreak = 0;
  let bestStreak = 0;
  let prevKey = "";
  const out: Milestone[] = [];
  for (let d = start; d <= today; d = addDays(d, 1)) {
    const dayRuns = byDate.get(d) ?? [];
    for (const r of dayRuns) {
      m.runs += 1;
      m.minutes += r.minutes;
      if (r.km !== null) {
        m.km += r.km;
        if (r.km > m.longestKm) m.longestKm = r.km;
      }
      if (r.minutes > m.longestRun) m.longestRun = r.minutes;
      const c = country.get(r.placeId);
      if (c) seenCountries.add(c);
      if (r.siteId && sitePlace.get(r.siteId) === r.placeId) seenSites.add(r.siteId);
      if (weekday(d) > 5) m.weekendRuns += 1;
    }
    if (dayRuns.length > 0) {
      if (lastRunDate && diffDays(d, lastRunDate) >= 14) m.comebacks += 1;
      lastRunDate = d;
    }
    m.countries = seenCountries.size;
    m.sites = seenSites.size;
    if (rainDates.has(d)) m.rainChecks += 1;
    if (weekday(d) === 5 && perfect.has(weekStart(d))) m.perfectWeeks += 1;
    if (weekday(d) <= 5) {
      const kept = dayRuns.length > 0 || rainDates.has(d);
      if (kept) {
        currentStreak += 1;
        if (currentStreak > bestStreak) bestStreak = currentStreak;
      } else if (d !== today) {
        currentStreak = 0;
      }
    }
    m.streak = bestStreak;
    const key = JSON.stringify(m);
    if (key !== prevKey) {
      out.push({ date: d, metrics: { ...m } });
      prevKey = key;
    }
  }
  return out;
}

export type TierView = { threshold: number; title: string; earned: boolean; earnedDate: string | null };
export type FamilyView = {
  key: string;
  title: string;
  blurb: string;
  unit: string;
  glyph: string;
  value: number;
  earnedCount: number;
  tiers: TierView[];
  next: { threshold: number; title: string; remaining: number } | null;
  /** Every tier of the family is earned. */
  crowned: boolean;
};
export type SeasonBadge = { id: string; year: number; title: string; earnedDate: string | null; count: number };
export type BadgeSet = { families: FamilyView[]; seasons: SeasonBadge[]; earnedIds: string[] };

function earnedDateFor(history: Milestone[], metric: keyof Metrics, threshold: number): string | null {
  for (const h of history) if (h.metrics[metric] >= threshold) return h.date;
  return null;
}

export function computeBadges(runs: Run[], places: Place[], rain: RainCheck[], today: string, sites: Site[] = []): BadgeSet {
  const history = buildHistory(runs, places, rain, today, sites);
  const latest: Metrics = history.length ? history[history.length - 1].metrics : zeroMetrics();
  const earnedIds: string[] = [];
  const families: FamilyView[] = FAMILIES.map((f) => {
    const tiers: TierView[] = f.tiers.map((t) => {
      const earnedDate = earnedDateFor(history, f.metric, t.threshold);
      const earned = earnedDate !== null;
      if (earned) earnedIds.push(`${f.key}:${t.threshold}`);
      return { threshold: t.threshold, title: t.title, earned, earnedDate };
    });
    const nextTier = tiers.find((t) => !t.earned) ?? null;
    return {
      key: f.key,
      title: f.title,
      blurb: f.blurb,
      unit: f.unit,
      glyph: f.glyph,
      value: latest[f.metric],
      earnedCount: tiers.filter((t) => t.earned).length,
      tiers,
      next: nextTier ? { threshold: nextTier.threshold, title: nextTier.title, remaining: nextTier.threshold - latest[f.metric] } : null,
      crowned: tiers.length > 0 && tiers.every((t) => t.earned),
    };
  });

  // Seasons: one per calendar year with SEASON_THRESHOLD runs, dated on the last run that
  // crossed the line.
  const perYear = new Map<number, Run[]>();
  for (const r of runs) {
    if (r.deleted) continue;
    const y = parseInt(r.date.slice(0, 4), 10);
    const list = perYear.get(y);
    if (list) list.push(r);
    else perYear.set(y, [r]);
  }
  const years = [...perYear.keys()].sort((a, b) => b - a);
  const seasons: SeasonBadge[] = years.map((year) => {
    const list = perYear.get(year)!.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const earnedDate = list.length >= SEASON_THRESHOLD ? list[SEASON_THRESHOLD - 1].date : null;
    if (earnedDate) earnedIds.push(`season:${year}`);
    return { id: `season:${year}`, year, title: `Season ${year}`, earnedDate, count: list.length };
  });

  return { families, seasons, earnedIds };
}

export type BadgeInfo = {
  id: string;
  title: string;
  familyTitle: string;
  glyph: string;
  tierLabel: string;
  tierIndex: number;
  /** 1..6 material ladder; 0 means the gold season material. */
  material: number;
  earned: boolean;
  earnedDate: string | null;
  crown: boolean;
  year: number | null;
};

/** Resolve a family tier id ("runs:25") or a season id ("season:2026"). */
export function badgeById(id: string, set: BadgeSet): BadgeInfo | null {
  if (id.startsWith("season:")) {
    const raw = id.slice(7);
    if (!/^\d{4}$/.test(raw)) return null;
    const year = parseInt(raw, 10);
    const season = set.seasons.find((s) => s.year === year);
    const earnedDate = season?.earnedDate ?? null;
    return { id, title: `Season ${year}`, familyTitle: "Season medal", glyph: "star", tierLabel: String(year % 100), tierIndex: -1, material: 0, earned: earnedDate !== null, earnedDate, crown: false, year };
  }
  const [key, thresholdRaw] = id.split(":");
  const family = set.families.find((f) => f.key === key);
  if (!family) return null;
  const index = family.tiers.findIndex((t) => String(t.threshold) === thresholdRaw);
  if (index < 0) return null;
  const tier = family.tiers[index];
  return {
    id,
    title: tier.title,
    familyTitle: family.title,
    glyph: family.glyph,
    tierLabel: String(index + 1),
    tierIndex: index,
    material: materialOfTier(index),
    earned: tier.earned,
    earnedDate: tier.earnedDate,
    crown: family.crowned,
    year: null,
  };
}

