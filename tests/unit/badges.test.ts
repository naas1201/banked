import test from "node:test";
import assert from "node:assert/strict";
import type { Run } from "../../src/shared/types.ts";
import { P, R, T } from "./fixtures.ts";
import { FAMILIES, SEASON_THRESHOLD, buildHistory, computeBadges } from "../../src/shared/badges.ts";
import { addDays, weekday } from "../../src/shared/dates.ts";

const empty = computeBadges([], [], [], "2026-11-10");

test("empty shelf: every family locked, first tier named", () => {
  assert.equal(empty.families.length, FAMILIES.length);
  for (const f of empty.families) {
    assert.equal(f.earnedCount, 0);
    assert.equal(f.value, 0);
    assert.equal(f.next?.threshold, FAMILIES.find((d) => d.key === f.key)!.tiers[0].threshold);
  }
  assert.deepEqual(empty.seasons, []);
  assert.deepEqual(empty.earnedIds, []);
});

test("first run earns First Step and dates it", () => {
  const set = computeBadges([T("2026-11-09")], [], [], "2026-11-10");
  const runs = set.families.find((f) => f.key === "runs")!;
  assert.equal(runs.earnedCount, 1);
  assert.equal(runs.tiers[0].earnedDate, "2026-11-09");
  assert.equal(runs.tiers[1].earned, false);
  assert.ok(set.earnedIds.includes("runs:1"));
});

test("two perfect weeks (10 weekday runs) earn the weekly tier on the friday", () => {
  const runs: Run[] = [];
  for (const d of ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-09", "2026-11-10", "2026-11-11", "2026-11-12", "2026-11-13"]) runs.push(T(d));
  const set = computeBadges(runs, [], [], "2026-11-13");
  const weeks = set.families.find((f) => f.key === "weeks")!;
  assert.equal(weeks.value, 2);
  assert.equal(weeks.tiers[0].earnedDate, "2026-11-06");
  const time = set.families.find((f) => f.key === "time")!;
  assert.equal(time.value, 300);
  assert.equal(time.tiers[0].threshold, 300);
  assert.equal(time.tiers[0].earnedDate, "2026-11-13");
});

test("measured km only, never estimated", () => {
  const runs = [T("2026-11-09", 30, 5, "p_makati", { id: "a" }), T("2026-11-10", 30, 5, "p_makati", { id: "b" }), T("2026-11-11", 30, null, "p_makati", { id: "c" })];
  const set = computeBadges(runs, [], [], "2026-11-11");
  const km = set.families.find((f) => f.key === "km")!;
  assert.equal(km.value, 10);
  assert.equal(km.tiers[0].earnedDate, "2026-11-10"); // crossing day, not the run without km
});

test("countries tier and season badge", () => {
  const places = [P("p_makati", "Philippines", "Makati"), P("p_paris", "France", "Paris")];
  const runs = [T("2026-11-09", 30, null, "p_makati"), T("2026-11-10", 30, null, "p_paris")];
  const set = computeBadges(runs, places, [], "2026-11-10");
  const countries = set.families.find((f) => f.key === "countries")!;
  assert.equal(countries.value, 2);
  assert.equal(countries.tiers[0].earnedDate, "2026-11-10");
});

test("a season needs 150 runs in one calendar year and is dated on the crossing run", () => {
  const runs: Run[] = [];
  let d = "2026-01-05"; // Monday
  while (runs.length < SEASON_THRESHOLD) {
    if (weekday(d) <= 5) runs.push(T(d, 30, null, "p_makati", { id: `s-${d}` }));
    d = addDays(d, 1);
  }
  const set = computeBadges(runs, [P("p_makati", "Philippines", "Makati")], [], "2026-12-31");
  const ordered = runs.map((r) => r.date).sort();
  assert.equal(set.seasons.length, 1);
  assert.equal(set.seasons[0].title, "Season 2026");
  assert.equal(set.seasons[0].earnedDate, ordered[SEASON_THRESHOLD - 1]);
  assert.ok(set.earnedIds.includes("season:2026"));

  const short = computeBadges(runs.slice(0, SEASON_THRESHOLD - 1), [P("p_makati", "Philippines", "Makati")], [], "2026-12-31");
  assert.equal(short.seasons[0].earnedDate, null);
});

test("history is cumulative day by day including weekends", () => {
  const runs = [T("2026-11-07"), T("2026-11-08")]; // Saturday and Sunday
  const h = buildHistory(runs, [], [], "2026-11-08");
  assert.equal(h.length, 2);
  assert.equal(h[0].metrics.runs, 1);
  assert.equal(h[1].metrics.runs, 2);
});

test("deleted rows never earn anything", () => {
  const set = computeBadges([T("2026-11-09", 30, 5, "p_makati", { deleted: 1 })], [], [R("2026-11-10", 1)], "2026-11-10");
  assert.deepEqual(set.earnedIds, []);
});
