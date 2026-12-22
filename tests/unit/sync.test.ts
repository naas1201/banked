import test from "node:test";
import assert from "node:assert/strict";
import { emptyState, zeroCursors } from "../../src/shared/types.ts";
import { applyServerResponse, collectChanges, hasPendingChanges, mergeTable } from "../../src/shared/sync.ts";
import { T } from "./fixtures.ts";

test("mergeTable keeps the newer local row and leaves it dirty", () => {
  const local = [T("2026-11-09", 30, null, "p_makati", { id: "a", updatedAt: 200 })];
  const incoming = [T("2026-11-09", 10, null, "p_makati", { id: "a", updatedAt: 100 })];
  const out = mergeTable(local, incoming, (r) => r.id, ["a"]);
  assert.equal(out.rows[0].minutes, 30);
  assert.deepEqual(out.dirty, ["a"]);
});

test("mergeTable accepts a newer incoming row and clears dirty", () => {
  const local = [T("2026-11-09", 30, null, "p_makati", { id: "a", updatedAt: 100 })];
  const incoming = [T("2026-11-09", 40, null, "p_makati", { id: "a", updatedAt: 100 })];
  const out = mergeTable(local, incoming, (r) => r.id, ["a"]);
  assert.equal(out.rows[0].minutes, 40);
  assert.deepEqual(out.dirty, []);
});

test("collectChanges only ships dirty rows", () => {
  const state = emptyState();
  state.runs = [T("2026-11-09", 30, null, "p_makati", { id: "a" }), T("2026-11-10", 30, null, "p_makati", { id: "b" })];
  state.places = [{ id: "p_makati", country: "Philippines", city: "Makati", deleted: 0, createdAt: 1, updatedAt: 1 }];
  state.rain = [{ date: "2026-11-11", reason: "", deleted: 0, createdAt: 1, updatedAt: 1 }];
  state.settings = { goal_minutes: "150" };
  state.settingStamps = { goal_minutes: 77 };
  state.sites = [{ id: "s_loop", placeId: "p_makati", name: "Loop", deleted: 0, createdAt: 1, updatedAt: 1 }];
  state.dirty = { runs: ["b"], places: ["p_makati"], sites: ["s_loop"], rain: ["2026-11-11"], settings: ["goal_minutes"] };
  assert.equal(hasPendingChanges(state), true);
  const changes = collectChanges(state);
  assert.deepEqual(changes.runs.map((r) => r.id), ["b"]);
  assert.equal(changes.places.length, 1);
  assert.deepEqual(changes.sites.map((s) => s.id), ["s_loop"]);
  assert.equal(changes.rain.length, 1);
  assert.deepEqual(changes.settings, [{ key: "goal_minutes", value: "150", updatedAt: 77 }]);
});

test("applyServerResponse advances cursors, merges and clears pushed dirty rows", () => {
  const state = emptyState();
  state.runs = [T("2026-11-09", 30, null, "p_makati", { id: "a", updatedAt: 100 })];
  state.dirty.runs = ["a"];
  state.settings = { goal_minutes: "150" };
  state.settingStamps = { goal_minutes: 100 };
  state.dirty.settings = ["goal_minutes"];
  const out = applyServerResponse(state, {
    serverTime: 5000,
    since: { runs: 100, places: 0, sites: 0, rain: 0, settings: 100 },
    changes: {
      runs: [T("2026-11-09", 30, null, "p_makati", { id: "a", updatedAt: 100 })],
      places: [],
      sites: [],
      rain: [],
      settings: [{ key: "goal_minutes", value: "150", updatedAt: 100 }],
    },
  });
  assert.deepEqual(out.since, { runs: 100, places: 0, sites: 0, rain: 0, settings: 100 });
  assert.equal(out.lastSyncAt, 5000);
  assert.deepEqual(out.dirty, { runs: [], places: [], sites: [], rain: [], settings: [] });
  assert.equal(hasPendingChanges(out), false);
  const again = applyServerResponse(out, { serverTime: 5001, since: zeroCursors(), changes: { runs: [], places: [], sites: [], rain: [], settings: [] } });
  assert.deepEqual(again.since, { runs: 100, places: 0, sites: 0, rain: 0, settings: 100 }); // never moves backwards
});

test("a remote delete (soft tombstone) replaces a live local row", () => {
  const local = [T("2026-11-09", 30, null, "p_makati", { id: "a", updatedAt: 100 })];
  const incoming = [T("2026-11-09", 30, null, "p_makati", { id: "a", updatedAt: 300, deleted: 1 })];
  const out = mergeTable(local, incoming, (r) => r.id, []);
  assert.equal(out.rows[0].deleted, 1);
});
