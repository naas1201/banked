import type { Place, RainCheck, Run } from "./types.ts";
import { addDays, weekStart, weekday } from "./dates.ts";
import { accountStart, buildDayIndex, perfectWeeks } from "./stats.ts";

export type Metrics = { runs: number; minutes: number; km: number; perfectWeeks: number; countries: number };
export type Milestone = { date: string; metrics: Metrics };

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
];

/** Cumulative metrics, one entry per day that had a run, in date order. */
export function buildHistory(runs: Run[], places: Place[], rain: RainCheck[], today: string): Milestone[] {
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
  const perfect = new Set(perfectWeeks(buildDayIndex(runs, rain), today, start));
  const seen = new Set<string>();
  const out: Milestone[] = [];
  const m: Metrics = { runs: 0, minutes: 0, km: 0, perfectWeeks: 0, countries: 0 };
  for (let d = start; d <= today; d = addDays(d, 1)) {
    for (const r of byDate.get(d) ?? []) {
      m.runs += 1;
      m.minutes += r.minutes;
      if (r.km !== null) m.km += r.km;
      const c = country.get(r.placeId);
      if (c) seen.add(c);
    }
    m.countries = seen.size;
    if (weekday(d) === 5 && perfect.has(weekStart(d))) m.perfectWeeks += 1;
    if (m.runs > 0 || m.perfectWeeks > 0) out.push({ date: d, metrics: { ...m } });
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
};
export type SeasonBadge = { id: string; year: number; title: string; earnedDate: string | null; count: number };
export type BadgeSet = { families: FamilyView[]; seasons: SeasonBadge[]; earnedIds: string[] };

export function earnedDateFor(history: Milestone[], metric: keyof Metrics, threshold: number): string | null {
  for (const h of history) if (h.metrics[metric] >= threshold) return h.date;
  return null;
}

export function computeBadges(runs: Run[], places: Place[], rain: RainCheck[], today: string): BadgeSet {
  const history = buildHistory(runs, places, rain, today);
  const latest: Metrics = history.length
    ? history[history.length - 1].metrics
    : { runs: 0, minutes: 0, km: 0, perfectWeeks: 0, countries: 0 };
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

export function badgeTitle(id: string, set: BadgeSet): string {
  if (id.startsWith("season:")) return set.seasons.find((s) => s.id === id)?.title ?? "Season";
  const [key, threshold] = id.split(":");
  const family = set.families.find((f) => f.key === key);
  const tier = family?.tiers.find((t) => String(t.threshold) === threshold);
  return tier?.title ?? "Badge";
}
