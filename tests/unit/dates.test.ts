import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, dateInZone, dayLabel, daysInMonth, diffDays, isValidDate, isoWeekNumber, localDateOf, monthKey, monthLabel,
  monthWeekdayGrid, nextMonth, prevMonth, relativeDayLabel, scheduledDays, weekKey, weekStart, weekday,
} from "../../src/shared/dates.ts";

test("dates validate real calendar days only", () => {
  assert.equal(isValidDate("2026-12-21"), true);
  assert.equal(isValidDate("2026-02-29"), false);
  assert.equal(isValidDate("2024-02-29"), true);
  assert.equal(isValidDate("2026-13-01"), false);
  assert.equal(isValidDate("21-12-2026"), false);
  assert.equal(isValidDate("2026-12-21T00:00:00Z"), false);
});

test("arithmetic crosses months, years and leap days", () => {
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(addDays("2026-03-01", -1), "2026-02-28");
  assert.equal(addDays("2024-03-01", -1), "2024-02-29");
  assert.equal(diffDays("2026-12-25", "2026-12-21"), 4);
});

test("weekday, week start and ISO week keys", () => {
  assert.equal(weekday("2026-12-21"), 1); // Monday
  assert.equal(weekday("2026-12-27"), 7); // Sunday
  assert.equal(weekStart("2026-12-24"), "2026-12-21");
  assert.equal(weekStart("2026-12-27"), "2026-12-21");
  assert.deepEqual(scheduledDays("2026-12-24"), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"]);
  assert.equal(isoWeekNumber("2026-12-21"), 52);
  assert.equal(weekKey("2026-12-31"), "2026-W53");
  assert.equal(weekKey("2027-01-01"), "2026-W53"); // Thursday belongs to 2026
});

test("ISO weeks roll into the next year when the week holds January 1st", () => {
  assert.equal(weekKey("2024-12-30"), "2025-W01"); // week of Mon 30 Dec 2024 holds Thu 2 Jan 2025
  assert.equal(isoWeekNumber("2024-12-30"), 1);
  assert.equal(weekKey("2025-12-29"), "2026-W01");
  assert.equal(isoWeekNumber("2025-12-29"), 1);
  assert.equal(weekKey("2026-01-04"), "2026-W01"); // Sunday still in week 1
  assert.equal(weekKey("2026-01-05"), "2026-W02");
  for (let year = 2019; year <= 2027; year++) {
    const weeks = new Set([...Array(7)].map((_, i) => weekKey(addDays(`${year}-12-28`, i))));
    assert.ok(weeks.size >= 1);
  }
});

test("zone dates come from the named timezone, not from UTC", () => {
  const instant = Date.UTC(2026, 11, 21, 20, 30); // 20:30 UTC
  assert.equal(dateInZone(instant, "Asia/Manila"), "2026-12-22"); // 04:30 next day in Manila
  assert.equal(dateInZone(instant, "UTC"), "2026-12-21");
  assert.equal(dateInZone(instant, "Europe/Paris"), "2026-12-21");
});

test("month helpers", () => {
  assert.equal(monthKey("2026-12-21"), "2026-12");
  assert.equal(nextMonth("2026-12"), "2027-01");
  assert.equal(prevMonth("2026-01"), "2025-12");
  assert.equal(daysInMonth("2026-02"), 28);
  assert.equal(daysInMonth("2024-02"), 29);
  assert.equal(monthLabel("2026-12"), "Dec 2026");
});

test("weekday grid keeps Monday-Friday columns", () => {
  const grid = monthWeekdayGrid("2026-12"); // 1 Dec 2026 is a Tuesday
  for (const row of grid) assert.equal(row.length, 5);
  assert.deepEqual(grid[0], [null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"]);
  assert.deepEqual(grid[grid.length - 1], ["2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null]);
  const flat = grid.flat().filter((d) => d !== null);
  assert.equal(flat.length, 23); // every weekday of December 2026
  for (const d of flat) assert.ok(weekday(d as string) <= 5);
});

test("a month starting on Saturday opens on the following Monday", () => {
  const grid = monthWeekdayGrid("2026-08"); // 1 Aug 2026 is a Saturday
  assert.deepEqual(grid[0][0], "2026-08-03");
});

test("labels", () => {
  assert.equal(dayLabel("2026-12-21"), "Mon 21 Dec");
  assert.equal(relativeDayLabel("2026-12-21", "2026-12-21"), "Today");
  assert.equal(relativeDayLabel("2026-12-20", "2026-12-21"), "Yesterday");
  assert.equal(relativeDayLabel("2026-12-19", "2026-12-21"), "Sat 19 Dec");
  assert.equal(localDateOf(new Date(2026, 11, 21, 23, 30)), "2026-12-21");
});
