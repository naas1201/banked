import test from "node:test";
import assert from "node:assert/strict";
import { FAMILIES, badgeById, computeBadges, materialOfTier } from "../../src/shared/badges.ts";
import { buildPassport, stampKeyOf } from "../../src/shared/passport.ts";
import { yearbooks } from "../../src/shared/yearbook.ts";
import { addDays } from "../../src/shared/dates.ts";
import { P, R, T } from "./fixtures.ts";

const fam = (set: ReturnType<typeof computeBadges>, key: string) => set.families.find((f) => f.key === key)!;
const tierDate = (set: ReturnType<typeof computeBadges>, key: string, threshold: number) =>
  fam(set, key).tiers.find((t) => t.threshold === threshold)?.earnedDate ?? null;

test("streak family earns 3 and 7 days on the right dates and a gap resets", () => {
  const three = computeBadges([T("2026-11-02"), T("2026-11-03")], [], [R("2026-11-04")], "2026-11-04");
  assert.equal(fam(three, "streak").value, 3);
  assert.equal(tierDate(three, "streak", 3), "2026-11-04");

  const runs = ["2026-11-02", "2026-11-03", "2026-11-04", "2026-11-05", "2026-11-06", "2026-11-10", "2026-11-12", "2026-11-13", "2026-11-16"];
  const rain = [R("2026-11-09")];
  const seven = computeBadges(runs.map((d) => T(d)), [], rain, "2026-11-16");
  assert.equal(tierDate(seven, "streak", 3), "2026-11-04");
  assert.equal(tierDate(seven, "streak", 7), "2026-11-10");
  assert.equal(tierDate(seven, "streak", 14), null);
  assert.equal(fam(seven, "streak").value, 7);
});

test("comeback needs a 14 day gap between runs", () => {
  const close = computeBadges([T("2026-11-02"), T("2026-11-15")], [], [], "2026-11-15");
  assert.equal(tierDate(close, "comebacks", 1), null);
  const back = computeBadges(
    [T("2026-11-02"), T("2026-11-16"), T("2026-11-18"), T("2026-12-03")],
    [],
    [],
    "2026-12-03",
  );
  assert.equal(tierDate(back, "comebacks", 1), "2026-11-16");
  assert.equal(fam(back, "comebacks").value, 2);
  assert.equal(fam(back, "comebacks").crowned, true);
});

test("rain checks and weekend runs count toward their families", () => {
  const rain = [R("2026-11-04"), R("2026-11-05")];
  const runs = ["2026-11-07", "2026-11-08", "2026-11-14", "2026-11-15", "2026-11-21"].map((d) => T(d));
  const set = computeBadges(runs, [], rain, "2026-11-21");
  assert.equal(tierDate(set, "rain", 1), "2026-11-04");
  assert.equal(tierDate(set, "rain", 5), null);
  assert.equal(fam(set, "rain").value, 2);
  assert.equal(tierDate(set, "weekend", 5), "2026-11-21");
  assert.equal(fam(set, "weekend").value, 5);
  assert.equal(fam(set, "weekend").crowned, false);
});

test("longest run and big day use single-run records", () => {
  const twoSmall = computeBadges([T("2026-11-02", 30, 6), T("2026-11-03", 30, 6)], [], [], "2026-11-03");
  assert.equal(tierDate(twoSmall, "longest", 45), null);
  assert.equal(tierDate(twoSmall, "bigday", 10), null);
  const set = computeBadges(
    [T("2026-11-02", 30, 6), T("2026-11-03", 30, 6), T("2026-11-04", 50, 12), T("2026-11-05", 65, 22)],
    [],
    [],
    "2026-11-05",
  );
  assert.equal(tierDate(set, "longest", 45), "2026-11-04");
  assert.equal(tierDate(set, "longest", 60), "2026-11-05");
  assert.equal(tierDate(set, "longest", 90), null);
  assert.equal(tierDate(set, "bigday", 10), "2026-11-04");
  assert.equal(tierDate(set, "bigday", 21.1), "2026-11-05");
  assert.equal(tierDate(set, "bigday", 42.2), null);
});

test("all families total 47 tiers and a complete family is crowned", () => {
  assert.equal(FAMILIES.length, 11);
  assert.equal(FAMILIES.reduce((n, f) => n + f.tiers.length, 0), 47);
  const places = Array.from({ length: 10 }, (_, i) => P(`p_c${i}`, `Country ${i}`, `City ${i}`));
  const runs = places.map((p, i) => T(addDays("2026-10-01", i), 30, null, p.id));
  const set = computeBadges(runs, places, [], "2026-11-01");
  const countries = fam(set, "countries");
  assert.equal(countries.earnedCount, 4);
  assert.equal(countries.crowned, true);
  assert.equal(fam(set, "runs").crowned, false);
  assert.equal(materialOfTier(0), 1);
  assert.equal(materialOfTier(5), 6);
  assert.equal(materialOfTier(9), 6);
});

test("badgeById resolves a family tier and a season", () => {
  const runs = Array.from({ length: 150 }, (_, i) => T(addDays("2026-01-01", i), 30, null, "p_paris"));
  const places = [P("p_paris", "France", "Paris")];
  const set = computeBadges(runs, places, [], "2026-12-22");
  const tier = badgeById("runs:25", set)!;
  assert.equal(tier.title, "Twenty Five");
  assert.equal(tier.tierLabel, "2");
  assert.equal(tier.material, 2);
  assert.equal(tier.glyph, "bolt");
  assert.equal(tier.earned, true);
  assert.equal(tier.crown, false);
  const tenPlaces = Array.from({ length: 10 }, (_, i) => P(`p_c${i}`, `Country ${i}`, `City ${i}`));
  const tenRuns = tenPlaces.map((p, i) => T(addDays("2026-10-01", i), 30, null, p.id));
  const tenSet = computeBadges(tenRuns, tenPlaces, [], "2026-11-01");
  const top = badgeById("countries:10", tenSet)!;
  assert.equal(top.title, "Ten Countries");
  assert.equal(top.tierLabel, "4");
  assert.equal(top.material, 4);
  assert.equal(top.crown, true);
  const season = badgeById("season:2026", set)!;
  assert.equal(season.title, "Season 2026");
  assert.equal(season.material, 0);
  assert.equal(season.tierLabel, "26");
  assert.equal(season.year, 2026);
  assert.equal(season.earned, true);
  assert.equal(badgeById("nope:1", set), null);
  assert.equal(badgeById("runs:999", set), null);
  assert.equal(badgeById("season:2026x", set), null);
});

test("passport groups cities by country with runs, minutes, km and dates", () => {
  const places = [P("p_paris", "France", "Paris"), P("p_lisbon", "Portugal", "Lisbon"), P("p_berlin", "Germany", "Berlin")];
  const runs = [
    T("2026-11-02", 30, null, "p_paris"),
    T("2026-11-05", 40, 5.5, "p_paris"),
    T("2026-11-03", 20, null, "p_paris", { deleted: 1 }),
    T("2026-11-10", 35, null, "p_lisbon"),
    T("2026-11-11", 50, 8, "p_unknown"),
  ];
  const pages = buildPassport(runs, places);
  assert.equal(pages.length, 2);
  assert.equal(pages[0].country, "France");
  assert.equal(pages[0].stamps.length, 1);
  const paris = pages[0].stamps[0];
  assert.equal(paris.city, "Paris");
  assert.equal(paris.key, "p_paris");
  assert.equal(paris.runs, 2);
  assert.equal(paris.minutes, 70);
  assert.equal(paris.km, 5.5);
  assert.equal(paris.firstDate, "2026-11-02");
  assert.equal(paris.lastDate, "2026-11-05");
  assert.equal(paris.siteId, undefined);
  assert.equal(pages[0].cities, 1);
  assert.equal(pages[0].runs, 2);
  assert.equal(pages[1].country, "Portugal");
  assert.equal(pages[1].firstDate, "2026-11-10");
});

test("passport stamp key reserves a site suffix for future jogging sites", () => {
  assert.equal(stampKeyOf({ placeId: "p_1" }), "p_1");
  assert.equal(stampKeyOf({ placeId: "p_1", siteId: "s_a" }), "p_1:s_a");
});

test("yearbook computes per-year totals, best month, streak and season", () => {
  const places = [P("p_paris", "France", "Paris"), P("p_lisbon", "Portugal", "Lisbon")];
  const runs = [
    T("2025-12-30", 30, null, "p_paris"),
    T("2026-11-02", 35, 5.5, "p_paris"),
    T("2026-11-03", 40, null, "p_lisbon"),
    T("2026-11-10", 99, 9, "p_lisbon", { deleted: 1 }),
    T("2026-12-01", 30, 4, "p_paris"),
  ];
  const rain = [R("2026-11-05")];
  const list = yearbooks(runs, places, rain, "2026-12-22");
  assert.equal(list.length, 2);
  assert.equal(list[0].year, 2026);
  assert.equal(list[0].runs, 3);
  assert.equal(list[0].minutes, 105);
  assert.equal(list[0].km, 9.5);
  assert.equal(list[0].activeMonths, 2);
  assert.equal(list[0].bestMonth, "2026-11");
  assert.equal(list[0].bestMonthMinutes, 75);
  assert.equal(list[0].countries, 2);
  assert.equal(list[0].cities, 2);
  assert.equal(list[0].longestStreak, 2);
  assert.equal(list[0].seasonEarned, false);
  assert.equal(list[0].firstDate, "2026-11-02");
  assert.equal(list[0].lastDate, "2026-12-01");
  assert.equal(list[1].year, 2025);
  assert.equal(list[1].runs, 1);
  assert.equal(list[1].minutes, 30);
  const many = Array.from({ length: 150 }, (_, i) => T(addDays("2026-01-01", i), 30, null, "p_paris"));
  const earned = yearbooks(many, places, [], "2026-12-22");
  assert.equal(earned[0].seasonEarned, true);
});
