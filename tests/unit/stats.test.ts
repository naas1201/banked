import test from "node:test";
import assert from "node:assert/strict";
import type { Run } from "../../src/shared/types.ts";
import { P, R, T } from "./fixtures.ts";
import {
  accountStart, buildDayIndex, computeStreak, distinctCountries, estimateKm, formatDuration,
  medianPace, monthSummary, monthlyMinutes, perfectWeeks, personalBests, placeUsage, totals, weekSummary,
} from "../../src/shared/stats.ts";

const idxOf = (runs: Run[], rain: Parameters<typeof buildDayIndex>[1] = []) => buildDayIndex(runs, rain);

test("account start ignores deleted rows", () => {
  assert.equal(accountStart([], []), null);
  assert.equal(accountStart([T("2026-11-10"), T("2026-11-06", 30, null, "p", { deleted: 1 }), T("2026-11-02")], []), "2026-11-02");
  assert.equal(accountStart([], [R("2026-11-04")]), "2026-11-04");
});

test("today still open neither breaks nor extends the streak", () => {
  const idx = idxOf([T("2026-11-09")]);
  const s = computeStreak(idx, "2026-11-10", "2026-11-09");
  assert.equal(s.current, 1);
  assert.equal(s.longest, 1);
});

test("a rain check keeps the streak and is counted", () => {
  const idx = idxOf([T("2026-11-09"), T("2026-11-11")], [R("2026-11-10")]);
  const s = computeStreak(idx, "2026-11-11", "2026-11-09");
  assert.equal(s.current, 3);
  assert.equal(s.currentRain, 1);
  assert.equal(s.longest, 3);
});

test("friday runs straight into monday", () => {
  const idx = idxOf([T("2026-11-05"), T("2026-11-06"), T("2026-11-09")]);
  const s = computeStreak(idx, "2026-11-09", "2026-11-05");
  assert.equal(s.current, 3);
  assert.equal(s.longest, 3);
});

test("a missed weekday resets the current streak but not the longest", () => {
  const idx = idxOf([T("2026-11-02"), T("2026-11-03"), T("2026-11-05"), T("2026-11-06")]);
  const s = computeStreak(idx, "2026-11-06", "2026-11-02");
  assert.equal(s.current, 2);
  assert.equal(s.longest, 2);
});

test("longest streak survives a later miss", () => {
  const runs = [T("2026-11-02"), T("2026-11-03"), T("2026-11-04"), T("2026-11-05"), T("2026-11-06"), T("2026-11-10")];
  const s = computeStreak(idxOf(runs), "2026-11-10", "2026-11-02");
  assert.equal(s.current, 1);
  assert.equal(s.longest, 5);
});

test("deleted rain checks do not keep a day", () => {
  const s = computeStreak(idxOf([T("2026-11-09")], [R("2026-11-10", 1)]), "2026-11-10", "2026-11-09");
  assert.equal(s.current, 1);
});

test("no history means no streak", () => {
  assert.deepEqual(computeStreak(idxOf([]), "2026-11-10", null), { current: 0, longest: 0, currentRain: 0, longestRain: 0 });
});

test("week summary counts minutes, runs, dots and goal percent", () => {
  const idx = idxOf([T("2026-11-09", 30), T("2026-11-10", 35), T("2026-11-11", 40)], [R("2026-11-12")]);
  const w = weekSummary(idx, "2026-11-12", "2026-11-12", 150);
  assert.equal(w.weekStart, "2026-11-09");
  assert.equal(w.minutes, 105);
  assert.equal(w.runs, 3);
  assert.equal(w.kept, 4);
  assert.equal(w.percent, 70);
  assert.deepEqual(w.dots, ["run", "run", "run", "rain", "future"]);
});

test("goal percent is capped at 100", () => {
  const idx = idxOf([T("2026-11-09", 200)]);
  assert.equal(weekSummary(idx, "2026-11-09", "2026-11-09", 150).percent, 100);
});

test("two runs on one day add up", () => {
  const idx = idxOf([T("2026-11-09", 20, null, "p", { id: "a" }), T("2026-11-09", 25, null, "p", { id: "b" })]);
  assert.equal(weekSummary(idx, "2026-11-09", "2026-11-09", 150).minutes, 45);
  assert.equal(totals([T("2026-11-09", 20, null, "p", { id: "a" }), T("2026-11-09", 25, null, "p", { id: "b" })]).runs, 2);
});

test("perfect weeks need all five weekdays and a finished week", () => {
  const runs: Run[] = [];
  for (const d of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-06"]) runs.push(T(d));
  const rain = [R("2026-11-05")];
  for (const d of ["2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"]) runs.push(T(d));
  const idx = idxOf(runs, rain);
  assert.deepEqual(perfectWeeks(idx, "2026-11-16", "2026-11-02"), ["2026-11-02", "2026-11-09"]);
  assert.deepEqual(perfectWeeks(idx, "2026-11-12", "2026-11-02"), ["2026-11-02"]);
  assert.deepEqual(perfectWeeks(idx, "2026-11-13", "2026-11-02"), ["2026-11-02", "2026-11-09"]); // lands on friday
});

test("a week that starts mid-account is never perfect", () => {
  const runs = [T("2026-11-04"), T("2026-11-05"), T("2026-11-06")];
  assert.deepEqual(perfectWeeks(idxOf(runs), "2026-11-09", "2026-11-04"), []);
});

test("totals sum only live rows and measured km", () => {
  const runs = [T("2026-11-09", 30, 5), T("2026-11-10", 40, null), T("2026-11-11", 20, 3.5, "p", { deleted: 1 })];
  assert.deepEqual(totals(runs), { runs: 2, minutes: 70, km: 5, kmRuns: 1 });
});

test("month summary and monthly minutes", () => {
  const runs = [T("2026-11-09", 30, 5), T("2026-11-10", 40), T("2026-12-01", 45, 7), T("2025-11-01", 20)];
  assert.deepEqual(monthSummary(runs, "2026-11"), { key: "2026-11", runs: 2, minutes: 70, km: 5 });
  const series = monthlyMinutes(runs, 2026);
  assert.equal(series.length, 12);
  assert.equal(series[10], 70);
  assert.equal(series[11], 45);
  assert.equal(series[0], 0);
});

test("personal bests", () => {
  const runs = [T("2026-11-09", 45), T("2026-11-10", 30), T("2026-11-11", 30), T("2026-12-01", 20)];
  const pb = personalBests(runs);
  assert.equal(pb.longestRun, 45);
  assert.equal(pb.bestWeek, 105);
  assert.equal(pb.bestMonth, 105);
  assert.equal(pb.mostRunsInMonth, 3);
});

test("pace needs three measured runs and is the median", () => {
  assert.equal(medianPace([T("2026-11-09", 30, 5), T("2026-11-10", 30, 5)]), null);
  const pace = medianPace([T("2026-11-09", 30, 5), T("2026-11-10", 32, 5), T("2026-11-11", 34, 5), T("2026-11-12", 30, null)]);
  assert.equal(pace, 6.4);
  assert.equal(estimateKm(32, pace), 5);
  assert.equal(estimateKm(32, null), null);
});

test("countries, place usage and duration format", () => {
  const places = [P("p_makati", "Philippines", "Makati"), P("p_paris", "France", "Paris"), P("p_dead", "Japan", "Tokyo", 1)];
  const runs = [T("2026-11-09", 30, null, "p_makati"), T("2026-11-10", 30, null, "p_paris"), T("2026-11-11", 30, null, "p_makati"), T("2026-11-12", 30, null, "p_dead")];
  assert.deepEqual(distinctCountries(runs, places), ["France", "Philippines"]);
  assert.equal(placeUsage(runs).get("p_makati")!.runs, 2);
  assert.equal(placeUsage(runs).get("p_makati")!.minutes, 60);
  assert.equal(formatDuration(45), "45m");
  assert.equal(formatDuration(150), "2h 30m");
  assert.equal(formatDuration(120), "2h 00m");
});
