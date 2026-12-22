import test from "node:test";
import assert from "node:assert/strict";
import { cleanChangeSet, cleanPlace, cleanRain, cleanRun, cleanSetting, cleanSyncRequest, cleanText, LIMITS } from "../../src/shared/validate.ts";
import { normalizePlaceName, placeId } from "../../src/shared/places.ts";

const run = (over: Record<string, unknown> = {}) => ({
  id: "7f6c0f4e-2d8a-4e4b-9d55-1a2b3c4d5e6f",
  date: "2026-11-09",
  minutes: 35,
  km: null,
  placeId: "p_1234abcd",
  siteId: "",
  note: "",
  deleted: 0,
  createdAt: 1700000000000,
  updatedAt: 1700000000100,
  ...over,
});

test("valid run passes unchanged", () => {
  assert.deepEqual(cleanRun(run()), run());
});

test("run km is optional, rounded and bounded", () => {
  assert.equal(cleanRun(run({ km: "" }))?.km, null);
  assert.equal(cleanRun(run({ km: 5.678 }))?.km, 5.68);
  assert.equal(cleanRun(run({ km: 201 })), null);
  assert.equal(cleanRun(run({ km: -1 })), null);
  assert.equal(cleanRun(run({ km: "5" })), null);
});

test("run minutes must be a whole number in range", () => {
  assert.equal(cleanRun(run({ minutes: 0 })), null);
  assert.equal(cleanRun(run({ minutes: 1441 })), null);
  assert.equal(cleanRun(run({ minutes: 30.5 })), null);
  assert.equal(cleanRun(run({ minutes: "30" })), null);
  assert.equal(cleanRun(run({ minutes: 1440 }))?.minutes, 1440);
});

test("run rejects bad dates, ids, notes and timestamps", () => {
  assert.equal(cleanRun(run({ date: "2026-02-30" })), null);
  assert.equal(cleanRun(run({ date: "tomorrow" })), null);
  assert.equal(cleanRun(run({ id: "has space" })), null);
  assert.equal(cleanRun(run({ id: "x".repeat(65) })), null);
  assert.equal(cleanRun(run({ note: "x".repeat(LIMITS.noteLen + 1) })), null);
  assert.equal(cleanRun(run({ note: "bad\u0007bell" })), null);
  assert.equal(cleanRun(run({ createdAt: 0 })), null);
  assert.equal(cleanRun(run({ updatedAt: 4102444800001 })), null);
  assert.equal(cleanRun(run({ deleted: 2 })), null);
  assert.equal(cleanRun(null), null);
  assert.equal(cleanRun("nope"), null);
});

test("updatedAt is never older than createdAt", () => {
  assert.equal(cleanRun(run({ createdAt: 2000, updatedAt: 1000 }))?.updatedAt, 2000);
});

test("unknown fields are dropped", () => {
  const cleaned = cleanRun(run({ role: "admin", owner: "someone" })) as unknown as Record<string, unknown>;
  assert.equal("role" in cleaned, false);
  assert.equal("owner" in cleaned, false);
});

const TODAY = "2026-11-10";

test("rain checks are weekday-only, bounded and never in the future", () => {
  const row = (date: string) => ({ date, reason: "", deleted: 0, createdAt: 1, updatedAt: 1 });
  assert.equal(cleanRain(row("2026-11-10"), TODAY)?.date, "2026-11-10"); // today is allowed
  assert.equal(cleanRain(row("2026-11-09"), TODAY)?.date, "2026-11-09"); // retroactive is allowed
  assert.equal(cleanRain(row("2026-11-11"), TODAY), null); // tomorrow is refused
  assert.equal(cleanRain(row("2099-01-02"), TODAY), null);
  const changeSet = cleanChangeSet({ rain: [row("2026-11-12")] }, TODAY);
  assert.equal(changeSet, null);
  const request = cleanSyncRequest({ since: {}, changes: { rain: [row("2026-11-12")] } }, TODAY);
  assert.equal(request, null);
});

test("rain checks are weekday-only and bounded", () => {
  assert.equal(cleanRain({ date: "2026-11-07", reason: "", deleted: 0, createdAt: 1, updatedAt: 1 }, TODAY), null); // Saturday
  assert.equal(cleanRain({ date: "2026-11-08", reason: "", deleted: 0, createdAt: 1, updatedAt: 1 }, TODAY), null); // Sunday
  assert.equal(cleanRain({ date: "2026-11-06", reason: "travel", deleted: 0, createdAt: 1, updatedAt: 1 }, TODAY)?.reason, "travel");
  assert.equal(cleanRain({ date: "2026-11-06", reason: "x".repeat(141), deleted: 0, createdAt: 1, updatedAt: 1 }, TODAY), null);
});

test("places need a country and a city, trimmed", () => {
  const p = cleanPlace({ id: "p_1234abcd", country: "  Philippines ", city: " Makati   City ", deleted: 0, createdAt: 1, updatedAt: 1 });
  assert.equal(p?.country, "Philippines");
  assert.equal(p?.city, "Makati City");
  assert.equal(cleanPlace({ id: "p_1234abcd", country: "", city: "Makati", deleted: 0, createdAt: 1, updatedAt: 1 }), null);
  assert.equal(cleanPlace({ id: "p_1234abcd", country: "x".repeat(61), city: "Makati", deleted: 0, createdAt: 1, updatedAt: 1 }), null);
});

test("settings keys and values are constrained", () => {
  assert.equal(cleanSetting({ key: "goal_minutes", value: "150", updatedAt: 1 })?.value, "150");
  assert.equal(cleanSetting({ key: "Goal", value: "1", updatedAt: 1 }), null);
  assert.equal(cleanSetting({ key: "x", value: "y".repeat(201), updatedAt: 1 }), null);
  assert.equal(cleanSetting({ key: "goal_minutes", value: 150, updatedAt: 1 }), null);
});

test("change sets reject wrong shapes and oversized batches", () => {
  assert.equal(cleanChangeSet({ runs: "not-an-array" }, TODAY), null);
  assert.equal(cleanChangeSet({ runs: [run({ minutes: -5 })] }, TODAY), null);
  const ok = cleanChangeSet({ runs: [run()], places: [], rain: [], settings: [] }, TODAY);
  assert.equal(ok?.runs.length, 1);
  const request = cleanSyncRequest({ since: { runs: 5, places: 0, rain: 0, settings: 0 }, changes: { runs: [] } }, TODAY);
  assert.deepEqual(request?.since, { runs: 5, places: 0, sites: 0, rain: 0, settings: 0 });
  assert.equal(cleanSyncRequest({ since: { runs: -1 } }, TODAY), null);
  assert.equal(cleanSyncRequest({ since: { runs: "5" } }, TODAY), null);
  assert.equal(cleanSyncRequest({ since: 0, changes: [] }, TODAY), null);
  const noChanges = cleanSyncRequest({ since: {} }, TODAY);
  assert.equal(noChanges?.changes.runs.length, 0);
  assert.equal(cleanSyncRequest([], TODAY), null);
  assert.equal(cleanSyncRequest({ since: [], changes: {} }, TODAY), null);
  assert.equal(cleanChangeSet([], TODAY), null);
});

test("cleanText collapses whitespace and rejects control characters", () => {
  assert.equal(cleanText("  a   b  ", 10), "a b");
  assert.equal(cleanText("a\nb", 10), null);
  assert.equal(cleanText("", 10, 1), null);
  assert.equal(cleanText(12, 10), null);
});

test("place names and ids are stable", () => {
  assert.equal(normalizePlaceName("  makati   city "), "Makati City");
  assert.equal(normalizePlaceName(""), null);
  assert.equal(placeId("Philippines", "Makati"), placeId("philippines", "makati"));
  assert.notEqual(placeId("Philippines", "Makati"), placeId("France", "Paris"));
  assert.match(placeId("France", "Paris"), /^p_[0-9a-f]{8}$/);
});
