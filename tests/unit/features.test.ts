import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_CHIPS, formatQuickChips, parseQuickChips } from "../../src/shared/prefs.ts";
import { IMPORT_MAX_ROWS, parseImport } from "../../src/shared/import.ts";
import { LIMITS } from "../../src/shared/validate.ts";
import { cleanRun } from "../../src/shared/validate.ts";
import { emptyState } from "../../src/shared/types.ts";
import type { Place, Run } from "../../src/shared/types.ts";
import { Store } from "../../src/client/store.ts";
import { P, T } from "./fixtures.ts";

const TODAY = "2026-12-22";

function runFixture(over: Record<string, unknown> = {}) {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    date: "2026-12-21",
    minutes: 35,
    km: null,
    placeId: "p_1234abcd",
    siteId: "",
    note: "",
    deleted: 0,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    ...over,
  };
}

test("quick chips parse defaults and rejects bad lists", () => {
  assert.deepEqual(parseQuickChips(undefined), DEFAULT_CHIPS);
  assert.deepEqual(parseQuickChips(""), DEFAULT_CHIPS);
  assert.deepEqual(parseQuickChips("20,30,60,90"), [20, 30, 60, 90]);
  assert.deepEqual(parseQuickChips("30, 35, 40, 45"), [30, 35, 40, 45]);
  assert.deepEqual(parseQuickChips("50,35,40,45"), [35, 40, 45, 50]);
  for (const bad of [
    "30,35,40",
    "30,35,40,45,50",
    "0,30,35,40",
    "30,35,40,1441",
    "30,35,40,40",
    "a,30,35,40",
    "30,35,40,45,",
    "30.5,35,40,45",
    "-30,35,40,45",
  ]) {
    assert.deepEqual(parseQuickChips(bad), DEFAULT_CHIPS, `expected default for ${bad}`);
  }
  const store = new Store();
  store.state = emptyState();
  assert.deepEqual(store.quickChips(), DEFAULT_CHIPS);
  store.setSetting("quick_chips", formatQuickChips([20, 30, 60, 90]));
  assert.deepEqual(store.quickChips(), [20, 30, 60, 90]);
});

test("quick bank uses last minutes and last place", () => {
  const store = new Store();
  store.state = emptyState();
  const place = store.addPlace("France", "Paris").place!;
  store.setSetting("last_place_id", place.id);
  store.setSetting("last_minutes", "40");
  assert.deepEqual(store.quickBankPreview(), { minutes: 40, placeId: place.id, siteId: "" });
  const run = store.quickBank(TODAY);
  assert.ok(run);
  assert.equal(run.date, TODAY);
  assert.equal(run.minutes, 40);
  assert.equal(run.km, null);
  assert.equal(run.placeId, place.id);
  assert.equal(run.note, "");
  assert.deepEqual(store.state.dirty.runs, [run.id]);

  // stored default is invalid: fall back to the most recent run's minutes
  store.setSetting("last_minutes", "0");
  assert.equal(store.quickBankPreview()?.minutes, 40);
});

test("quick bank falls back to the last run on a fresh device", () => {
  const store = new Store();
  store.state = emptyState();
  const place = store.addPlace("Portugal", "Lisbon").place!;
  const run = store.addRun({ date: "2026-12-20", minutes: 30, km: null, placeId: place.id });
  store.state.settings = {};
  store.state.settingStamps = {};
  store.state.runs.push({ ...run, id: "older", date: "2026-12-15", minutes: 45 });
  assert.deepEqual(store.quickBankPreview(), { minutes: 30, placeId: place.id, siteId: "" });
});

test("quick bank returns null without a place", () => {
  const store = new Store();
  store.state = emptyState();
  assert.equal(store.quickBankPreview(), null);
  assert.equal(store.quickBank(TODAY), null);
  assert.equal(store.state.runs.length, 0);
});

test("run note accepts 60 chars and rejects 61", () => {
  assert.equal(LIMITS.noteLen, 60);
  assert.equal(cleanRun(runFixture({ note: "x".repeat(60) }))?.note, "x".repeat(60));
  assert.equal(cleanRun(runFixture({ note: "x".repeat(61) })), null);
  assert.equal(cleanRun(runFixture({ note: "  short  " }))?.note, "short");
});

test("store add and update run keeps the note", () => {
  const store = new Store();
  store.state = emptyState();
  const place = store.addPlace("France", "Paris").place!;
  const run = store.addRun({ date: TODAY, minutes: 35, km: null, placeId: place.id, note: "Felt easy" });
  assert.equal(run.note, "Felt easy");
  store.updateRun(run.id, { date: TODAY, minutes: 35, km: null, placeId: place.id, note: "Cold morning" });
  assert.equal(store.runs().find((r) => r.id === run.id)?.note, "Cold morning");
  // a patch without a note keeps the stored note
  store.updateRun(run.id, { date: TODAY, minutes: 40, km: null, placeId: place.id });
  assert.equal(store.runs().find((r) => r.id === run.id)?.note, "Cold morning");
});

test("import parses a Banked export and skips bad rows", () => {
  const goodRain = { date: "2026-12-21", reason: "", deleted: 0, createdAt: 1_700_000_000_000, updatedAt: 1_700_000_000_000 };
  const futureRain = { ...goodRain, date: "2026-12-23" };
  const exportFile = {
    exportedAt: "2026-12-22T00:00:00.000Z",
    runs: [runFixture(), runFixture({ id: "bad-run", minutes: 0 }), runFixture({ id: "future-run", date: "2026-12-25" })],
    places: [P("p_1234abcd", "France", "Paris"), P("p_bad", "", "")],
    rain: [goodRain, futureRain],
    settings: { last_minutes: "40", "Bad Key": "x" },
  };
  const result = parseImport(JSON.stringify(exportFile), TODAY);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.payload.runs.length, 1);
  assert.equal(result.payload.places.length, 1);
  assert.equal(result.payload.rain.length, 1);
  assert.equal(result.payload.settings.length, 1);
  assert.equal(result.payload.settings[0].key, "last_minutes");
  assert.equal(result.payload.settings[0].value, "40");
  assert.equal(result.payload.skipped, 5);
});

test("import rejects non-JSON, non-export and oversize files", () => {
  const bad = parseImport("not json at all", TODAY);
  assert.equal(bad.ok, false);
  if (!bad.ok) assert.equal(bad.error, "That file is not valid JSON.");

  for (const text of ["{}", "[]", "null", JSON.stringify({ runs: "nope" }), JSON.stringify({ something: [] })]) {
    const res = parseImport(text, TODAY);
    assert.equal(res.ok, false, `expected refusal for ${text}`);
    if (!res.ok) assert.equal(res.error, "That file is not a Banked export.");
  }

  const oversized = parseImport("x".repeat(2_000_001), TODAY);
  assert.equal(oversized.ok, false);
  if (!oversized.ok) assert.equal(oversized.error, "That file is too large to import.");

  // one sync push carries at most 5000 runs and 8000 rows in total, so larger files are refused
  const tooManyRuns = JSON.stringify({ runs: Array.from({ length: LIMITS.push.runs + 1 }, () => ({})) });
  const res = parseImport(tooManyRuns, TODAY);
  assert.equal(res.ok, false);
  if (!res.ok) assert.equal(res.error, "That file is too large to import.");
  assert.equal(IMPORT_MAX_ROWS, LIMITS.totalRows);

  const noRows = parseImport(JSON.stringify({ runs: [], places: [], rain: [], settings: {} }), TODAY);
  assert.equal(noRows.ok, true);
  if (noRows.ok) {
    assert.equal(noRows.payload.runs.length, 0);
    assert.equal(noRows.payload.skipped, 0);
  }
});

test("store import merges last-write-wins and marks accepted rows dirty", () => {
  const store = new Store();
  store.state = emptyState();
  store.setSetting("goal_minutes", "150");
  const local: Run = { ...T("2026-12-20", 30, null, "p_1"), id: "r1", updatedAt: 2000, createdAt: 1000 };
  store.state.runs.push(local);

  const place: Place = { ...P("p_1", "France", "Paris"), updatedAt: 1000 };

  const counts = store.importData({
    runs: [
      { ...local, minutes: 99, updatedAt: 1000 }, // older: ignored
      { ...local, minutes: 31, updatedAt: 2000 }, // equal: replaces (same rule as sync)
      { ...T("2026-12-21", 40, null, "p_1"), id: "r2", updatedAt: 3000, createdAt: 2500 },
    ],
    places: [place],
    sites: [],
    rain: [],
    settings: [
      { key: "goal_minutes", value: "999", updatedAt: 1 }, // existing key: not imported
      { key: "last_minutes", value: "40", updatedAt: 1 }, // missing: imported
    ],
  });

  assert.equal(counts.runs, 2);
  assert.equal(counts.places, 1);
  assert.equal(counts.settings, 1);
  const r1 = store.state.runs.find((r) => r.id === "r1")!;
  assert.equal(r1.minutes, 31);
  assert.ok(store.state.dirty.runs.includes("r1"));
  assert.ok(store.state.dirty.runs.includes("r2"));
  assert.ok(store.state.dirty.places.includes("p_1"));
  assert.equal(store.state.settings["goal_minutes"], "150");
  assert.equal(store.state.settings["last_minutes"], "40");
  assert.ok(store.state.dirty.settings.includes("last_minutes"));
  assert.equal(store.state.settingStamps["last_minutes"], 1);

  // re-importing the same file changes nothing and reports nothing imported
  const again = store.importData({
    runs: [
      { ...local, minutes: 99, updatedAt: 1000 },
      { ...local, minutes: 31, updatedAt: 2000 },
      { ...T("2026-12-21", 40, null, "p_1"), id: "r2", updatedAt: 3000, createdAt: 2500 },
    ],
    places: [place],
    sites: [],
    rain: [],
    settings: [{ key: "last_minutes", value: "40", updatedAt: 1 }],
  });
  assert.deepEqual(again, { runs: 0, places: 0, sites: 0, rain: 0, settings: 0 });
});
