import test from "node:test";
import assert from "node:assert/strict";
import { normalizeSiteName, siteIdFor } from "../../src/shared/sites.ts";
import { cleanChangeSet, cleanCursors, cleanRun, cleanSite, cleanSyncRequest, LIMITS } from "../../src/shared/validate.ts";
import { buildPassport } from "../../src/shared/passport.ts";
import { FAMILIES, computeBadges } from "../../src/shared/badges.ts";
import { parseImport } from "../../src/shared/import.ts";
import { emptyState } from "../../src/shared/types.ts";
import { Store } from "../../src/client/store.ts";
import { P, S, T } from "./fixtures.ts";

const NOW = 1_700_000_000_000;

test("site names normalize and ids are deterministic per place", () => {
  assert.equal(normalizeSiteName("  rizal   park "), "Rizal Park");
  assert.equal(normalizeSiteName("   "), null);
  assert.equal(siteIdFor("p_1", "Rizal Park"), siteIdFor("p_1", " rizal  park "));
  assert.notEqual(siteIdFor("p_1", "Rizal Park"), siteIdFor("p_2", "Rizal Park"));
  assert.notEqual(siteIdFor("p_1", "Rizal Park"), siteIdFor("p_1", "Luneta"));
  assert.match(siteIdFor("p_1", "Rizal Park"), /^s_[0-9a-f]{8}$/);
});

test("cleanSite validates name, place and timestamps", () => {
  const base = { id: "s_1234abcd", placeId: "p_1234abcd", name: "  Rizal   Park ", deleted: 0, createdAt: NOW, updatedAt: NOW };
  const clean = cleanSite(base);
  assert.equal(clean?.name, "Rizal Park");
  assert.equal(clean?.placeId, "p_1234abcd");
  assert.equal(cleanSite({ ...base, name: "" }), null);
  assert.equal(cleanSite({ ...base, name: "x".repeat(61) }), null);
  assert.equal(cleanSite({ ...base, name: "bad\u0007name" }), null);
  assert.equal(cleanSite({ ...base, placeId: "" }), null);
  assert.equal(cleanSite({ ...base, id: "has space" }), null);
  assert.equal(cleanSite({ ...base, updatedAt: 0 }), null);
  assert.equal(cleanSite({ ...base, deleted: 2 }), null);
  assert.equal(cleanSite(null), null);
});

test("run siteId is optional, sanitized and missing defaults empty", () => {
  const base = { id: "r1", date: "2026-12-21", minutes: 30, km: null, placeId: "p_1234abcd", note: "", deleted: 0, createdAt: NOW, updatedAt: NOW };
  assert.equal(cleanRun(base)?.siteId, "");
  assert.equal(cleanRun({ ...base, siteId: "s_1234abcd" })?.siteId, "s_1234abcd");
  assert.equal(cleanRun({ ...base, siteId: "" })?.siteId, "");
  assert.equal(cleanRun({ ...base, siteId: "bad id" }), null);
  assert.equal(cleanRun({ ...base, siteId: 42 }), null);
});

test("change sets carry sites, cap them and stay backward compatible", () => {
  const site = { id: "s_1234abcd", placeId: "p_1234abcd", name: "Rizal Park", deleted: 0, createdAt: 1, updatedAt: 1 };
  const withSites = cleanChangeSet({ sites: [site] }, "2026-12-22");
  assert.equal(withSites?.sites.length, 1);
  assert.equal(cleanChangeSet({ runs: [] }, "2026-12-22")?.sites.length, 0);
  assert.equal(cleanChangeSet({ sites: Array.from({ length: LIMITS.push.sites + 1 }, () => site) }, "2026-12-22"), null);
  assert.equal(cleanChangeSet({ sites: [{ ...site, name: "" }] }, "2026-12-22"), null);
  assert.equal(LIMITS.push.sites, 1000);
  const oldCursors = cleanSyncRequest({ since: { runs: 1, places: 2, rain: 3, settings: 4 } }, "2026-12-22");
  assert.equal(oldCursors?.since.sites, 0);
  assert.deepEqual(cleanCursors({ runs: 1, places: 2, sites: 9, rain: 3, settings: 4 }), { runs: 1, places: 2, sites: 9, rain: 3, settings: 4 });
  assert.equal(cleanCursors({ sites: "5" }), null);
});

test("passport makes one stamp per site, keeps city stamps and counts cities once", () => {
  const places = [P("p_manila", "🇵🇭", "Manila"), P("p_paris", "France", "Paris")];
  const sites = [S("s_rizal", "p_manila", "Rizal Park"), S("s_luneta", "p_manila", "Luneta Loop"), S("s_dead", "p_manila", "Gone", 1)];
  const runs = [
    T("2026-12-01", 30, null, "p_manila", { siteId: "s_rizal" }),
    T("2026-12-02", 40, 6, "p_manila", { siteId: "s_rizal" }),
    T("2026-12-03", 25, null, "p_manila", { siteId: "s_luneta" }),
    T("2026-12-04", 35, null, "p_manila", { siteId: "s_dead" }),
    T("2026-12-05", 30, null, "p_manila", { siteId: "s_unknown" }),
    T("2026-12-06", 20, null, "p_paris", { siteId: "s_rizal" }),
    T("2026-12-07", 30, null, "p_manila", { siteId: "s_rizal", deleted: 1 }),
  ];
  const pages = buildPassport(runs, places, sites);
  assert.equal(pages.length, 2);
  const manila = pages.find((p) => p.country === "🇵🇭")!;
  assert.equal(manila.cities, 1);
  assert.equal(manila.stamps.length, 3);
  const rizal = manila.stamps.find((s) => s.siteId === "s_rizal")!;
  assert.equal(rizal.key, "p_manila:s_rizal");
  assert.equal(rizal.siteName, "Rizal Park");
  assert.equal(rizal.runs, 2);
  assert.equal(rizal.minutes, 70);
  assert.equal(rizal.km, 6);
  const city = manila.stamps.find((s) => !s.siteId)!;
  assert.equal(city.key, "p_manila");
  assert.equal(city.runs, 2);
  const paris = pages.find((p) => p.country === "France")!;
  assert.equal(paris.stamps[0].key, "p_paris");
  assert.equal(paris.stamps[0].siteId, undefined);
  assert.equal(paris.cities, 1);
});

test("sites badge family earns 1/3/5/10 and ignores deleted/unknown sites", () => {
  assert.equal(FAMILIES.length, 12);
  assert.equal(FAMILIES.reduce((n, f) => n + f.tiers.length, 0), 51);
  const places = [P("p_manila", "🇵🇭", "Manila"), P("p_paris", "France", "Paris")];
  const sites = [
    S("s1", "p_manila", "Rizal Park"),
    S("s2", "p_manila", "Luneta Loop"),
    S("s3", "p_manila", "Baywalk"),
    S("s4", "p_manila", "Gone", 1),
    S("s5", "p_paris", "Seine Loop"),
  ];
  const runs = [
    T("2026-12-01", 30, null, "p_manila", { siteId: "s1" }),
    T("2026-12-02", 30, null, "p_manila", { siteId: "s2" }),
    T("2026-12-03", 30, null, "p_manila", { siteId: "s3" }),
    T("2026-12-04", 30, null, "p_manila", { siteId: "s4" }),
    T("2026-12-05", 30, null, "p_manila", { siteId: "s_unknown" }),
    T("2026-12-06", 30, null, "p_manila", { siteId: "s3", deleted: 1 }),
    T("2026-12-07", 30, null, "p_manila", { siteId: "s5" }), // a Paris site on a Manila run is ignored
  ];
  const set = computeBadges(runs, places, [], "2026-12-07", sites);
  const fam = set.families.find((f) => f.key === "sites")!;
  assert.equal(fam.value, 3);
  assert.equal(fam.tiers[0].earnedDate, "2026-12-01");
  assert.equal(fam.tiers[1].earnedDate, "2026-12-03");
  assert.equal(fam.tiers[2].earned, false);
  assert.equal(fam.earnedCount, 2);
  assert.equal(set.earnedIds.includes("sites:3"), true);
  assert.equal(set.earnedIds.includes("sites:5"), false);
});

test("import accepts sites, caps them and keeps old exports without sites", () => {
  const site = { id: "s_1234abcd", placeId: "p_1234abcd", name: "Rizal Park", deleted: 0, createdAt: 1, updatedAt: 1 };
  const good = parseImport(JSON.stringify({ sites: [site, { ...site, id: "bad id" }] }), "2026-12-22");
  assert.equal(good.ok, true);
  if (good.ok) {
    assert.equal(good.payload.sites.length, 1);
    assert.equal(good.payload.skipped, 1);
  }
  const old = parseImport(JSON.stringify({ runs: [], places: [], rain: [], settings: {} }), "2026-12-22");
  assert.equal(old.ok, true);
  if (old.ok) assert.equal(old.payload.sites.length, 0);
  const tooMany = parseImport(JSON.stringify({ sites: Array.from({ length: LIMITS.push.sites + 1 }, (_, i) => ({ ...site, id: `s_${i}` })) }), "2026-12-22");
  assert.equal(tooMany.ok, false);
  if (!tooMany.ok) assert.equal(tooMany.error, "That file is too large to import.");
});

test("store sites add, defaults, run siteId and import/export round trip", () => {
  const store = new Store();
  store.state = emptyState();
  const place = store.addPlace("🇵🇭", "Manila").place!;
  assert.equal(store.addSite("p_missing", "X").error, "Pick a city first.");
  assert.ok(store.addSite(place.id, "  ").error);
  const rizal = store.addSite(place.id, "rizal park").site!;
  assert.equal(rizal.name, "Rizal Park");
  assert.equal(rizal.id, siteIdFor(place.id, "Rizal Park"));
  assert.equal(store.addSite(place.id, "Rizal Park").site?.id, rizal.id);
  const luneta = store.addSite(place.id, "Luneta Loop").site!;
  assert.equal(store.sitesForPlace(place.id).length, 2);
  assert.ok(store.state.dirty.sites.includes(rizal.id));
  assert.equal(store.defaultSiteFor(place.id), rizal.id);

  const run = store.addRun({ date: "2026-12-21", minutes: 30, km: null, placeId: place.id, siteId: luneta.id });
  assert.equal(run.siteId, luneta.id);
  assert.equal(store.setting("last_site_id", ""), luneta.id);
  assert.equal(store.quickBankPreview()?.siteId, luneta.id);
  // a site from another place is refused
  const other = store.addPlace("France", "Paris").place!;
  const wrong = store.addRun({ date: "2026-12-22", minutes: 20, km: null, placeId: other.id, siteId: luneta.id });
  assert.equal(wrong.siteId, "");
  store.updateRun(run.id, { date: "2026-12-21", minutes: 31, km: null, placeId: place.id, siteId: rizal.id });
  assert.equal(store.runs().find((r) => r.id === run.id)?.siteId, rizal.id);

  const exported = JSON.parse(store.exportJson()) as { sites: { id: string }[]; runs: { siteId: string }[] };
  assert.equal(exported.sites.length, 2);
  assert.equal(exported.runs[0].siteId, rizal.id);

  const fresh = new Store();
  fresh.state = emptyState();
  const res = fresh.importData({ runs: [], places: [place], sites: [rizal], rain: [], settings: [] });
  assert.equal(res.sites, 1);
  assert.ok(fresh.state.dirty.sites.includes(rizal.id));
  assert.equal(fresh.sites().length, 1);
});
