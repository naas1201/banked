import { emptyState } from "../shared/types.ts";
import { hasPendingChanges } from "../shared/sync.ts";
import { clearAuthKeyAndVault, clearLocalData, currentMonth, derive, getAuthKey, loadSeenBadges, recoverAuthKey, requestPersistence, saveSeenBadges, Store, setAuthKey, todayKey } from "./store.ts";
import { SyncEngine, type SyncStatus } from "./sync.ts";
import { checkKey } from "./api.ts";
import { animateSheetOut, bindSheetDrag, downloadBlob, downloadFile, h, icon, reducedMotion, toast, toastActionActive, toastActionRemaining } from "./ui.ts";
import type { Actions, Ctx, Draft, Tab, Ui } from "./ctx.ts";
import { formatQuickChips } from "../shared/prefs.ts";
import { parseImport } from "../shared/import.ts";
import { LIMITS } from "../shared/validate.ts";
import { nextMonth, prevMonth } from "../shared/dates.ts";
import { yearbooks } from "../shared/yearbook.ts";
import { yearbookPoster } from "./poster.ts";
import { renderHome, afterHome, renderSaveState } from "./views/home.ts";
import { renderCalendar } from "./views/calendar.ts";
import { renderBadges, renderReveal } from "./views/badges.ts";
import { renderAuth } from "./views/auth.ts";
import { renderTabbar } from "./views/tabbar.ts";
import { renderSheets } from "./views/sheets.ts";

const store = new Store();
const sync = new SyncEngine(store);
let suspended = false;

const ui: Ui = {
  tab: "home",
  month: currentMonth(),
  draft: null,
  placeOpen: false,
  placeNew: { country: "", city: "", error: "" },
  siteOpen: false,
  siteNew: { name: "", error: "" },
  settingsOpen: false,
  badge: null,
  passportOpen: false,
  yearbookYear: null,
  reveal: null,
  enter: false,
  anim: null,
  tabDir: null,
  monthDir: null,
  fresh: [],
  eraseArmed: false,
  authError: "",
  authBusy: false,
  sync: sync.status,
};

const app = () => document.getElementById("app") as HTMLElement;

function syncPill(state: SyncStatus): HTMLElement {
  const pending = state.pending > 0;
  const down = pending || state.phase === "offline" || state.phase === "error" || state.phase === "unauthorized" || state.phase === "rejected";
  const calm = !down && state.phase === "idle";
  const cls = `sync-pill${state.phase === "syncing" ? " is-syncing" : ""}${down ? " is-pending" : ""}${calm ? " is-calm" : ""}`;
  return h(
    "button",
    { type: "button", class: cls, "aria-label": "Sync status", onclick: () => actions.openSettings() },
    icon(down ? "cloudUp" : "cloudOk", 19, 1.9),
  );
}

function makeCtx(today: string): Ctx {
  return { store, derived: derive(store, today), ui, actions };
}

function mutate(fn: () => void): void {
  suspended = true;
  try {
    fn();
  } finally {
    suspended = false;
  }
  store.persist();
  if (hasPendingChanges(store.state)) sync.request();
}

function closeOverlayAnimated(after: () => void): void {
  const sheet = document.querySelector<HTMLElement>(".sheet-wrap:not(.on-top) .sheet") ?? document.querySelector<HTMLElement>(".sheet");
  if (sheet && !reducedMotion()) animateSheetOut(sheet, after);
  else after();
}

function findRunOn(date: string) {
  return store
    .runs()
    .filter((r) => r.date === date)
    .sort((a, b) => b.createdAt - a.createdAt)[0];
}

function draftFromRun(date: string): Draft {
  const existing = findRunOn(date);
  const lastPlace = store.setting("last_place_id", "");
  const placeMap = store.placeMap();
  const placeId = existing?.placeId ?? (placeMap.has(lastPlace) ? lastPlace : (store.places()[0]?.id ?? ""));
  const existingSite = existing?.siteId ? store.siteMap().get(existing.siteId) : undefined;
  const siteId = existingSite && existingSite.placeId === placeId ? existingSite.id : store.defaultSiteFor(placeId);
  return {
    date,
    minutes: String(existing?.minutes ?? store.setting("last_minutes", "35")),
    km: existing?.km !== null && existing?.km !== undefined ? String(existing.km) : "",
    kmOpen: existing?.km !== null && existing?.km !== undefined,
    placeId,
    siteId,
    note: existing?.note ?? "",
    runId: existing?.id ?? null,
  };
}

function announceBadges(): void {
  const freshNow = (): string[] | null => {
    const set = derive(store, todayKey()).badges;
    const seen = new Set(loadSeenBadges());
    const ids = set.earnedIds.filter((id) => !seen.has(id));
    return ids.length > 0 ? ids : null;
  };
  const first = freshNow();
  if (!first) return;
  ui.fresh = first;
  const show = (): void => {
    // recompute: if the run was undone inside the Undo window the badge is no longer earned
    const next = freshNow();
    ui.fresh = [];
    if (!next) return;
    saveSeenBadges([...loadSeenBadges(), ...next]);
    ui.reveal = { ids: next, index: 0 };
    render({ keepScroll: true });
  };
  window.setTimeout(() => {
    if (toastActionActive()) window.setTimeout(() => { if (!toastActionActive()) show(); }, toastActionRemaining() + 250);
    else show();
  }, 950);
}

const actions: Actions = {
  openRun(date) {
    ui.settingsOpen = false;
    ui.badge = null;
    ui.passportOpen = false;
    ui.yearbookYear = null;
    ui.draft = draftFromRun(date);
    ui.placeOpen = false;
    ui.siteOpen = false;
    ui.enter = true;
    ui.placeNew = { country: "", city: "", error: "" };
    if (!ui.draft.placeId) ui.placeOpen = true;
    render();
  },
  openToday() {
    actions.openRun(todayKey());
  },
  openSettings() {
    ui.draft = null;
    ui.placeOpen = false;
    ui.siteOpen = false;
    ui.badge = null;
    ui.passportOpen = false;
    ui.yearbookYear = null;
    ui.settingsOpen = true;
    ui.enter = true;
    ui.eraseArmed = false;
    render();
  },
  closeSheet() {
    if (ui.siteOpen) {
      ui.siteOpen = false;
      render();
      return;
    }
    if (ui.placeOpen) {
      ui.placeOpen = false;
      render();
      return;
    }
    closeOverlayAnimated(() => {
      ui.draft = null;
      ui.settingsOpen = false;
      ui.placeOpen = false;
      ui.siteOpen = false;
      ui.badge = null;
      ui.passportOpen = false;
      ui.yearbookYear = null;
      render();
    });
  },
  setTab(tab, dir) {
    if (ui.tab === tab) return;
    ui.tab = tab;
    ui.draft = null;
    ui.settingsOpen = false;
    ui.placeOpen = false;
    ui.siteOpen = false;
    ui.badge = null;
    ui.passportOpen = false;
    ui.yearbookYear = null;
    ui.tabDir = dir ?? null;
    const swap = (): void => render();
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (!dir && doc.startViewTransition && !reducedMotion()) doc.startViewTransition(swap);
    else swap();
  },
  setMonth(key, dir) {
    if (key > todayKey().slice(0, 7) || key === ui.month) return;
    ui.monthDir = dir ?? null;
    ui.month = key;
    render({ keepScroll: true });
  },
  openBadge(target) {
    ui.draft = null;
    ui.placeOpen = false;
    ui.siteOpen = false;
    ui.settingsOpen = false;
    ui.passportOpen = false;
    ui.yearbookYear = null;
    ui.badge = target;
    ui.enter = true;
    render({ keepScroll: true });
  },
  openPassport() {
    ui.draft = null;
    ui.placeOpen = false;
    ui.siteOpen = false;
    ui.settingsOpen = false;
    ui.badge = null;
    ui.yearbookYear = null;
    ui.passportOpen = true;
    ui.enter = true;
    render({ keepScroll: true });
  },
  openYearbook(year) {
    ui.draft = null;
    ui.placeOpen = false;
    ui.siteOpen = false;
    ui.settingsOpen = false;
    ui.badge = null;
    ui.passportOpen = false;
    ui.yearbookYear = year;
    ui.enter = true;
    render({ keepScroll: true });
  },
  closeReveal() {
    const reveal = ui.reveal;
    if (!reveal) return;
    ui.reveal = reveal.index + 1 < reveal.ids.length ? { ids: reveal.ids, index: reveal.index + 1 } : null;
    render({ keepScroll: true });
  },
  async exportYearbook(year) {
    const entry = yearbooks(store.runs(), store.places(), store.rain(), todayKey()).find((y) => y.year === year);
    if (!entry) return;
    const blob = await yearbookPoster(entry);
    if (!blob) {
      toast("Couldn't build the image.");
      return;
    }
    downloadBlob(`banked-${year}.png`, blob);
    toast("Yearbook image ready", { duration: 2400, icon: "check" });
  },
  quickBankToday() {
    const date = todayKey();
    const before = derive(store, date);
    let created: { id: string; minutes: number } | null = null;
    mutate(() => {
      const run = store.quickBank(date);
      if (run) {
        created = { id: run.id, minutes: run.minutes };
        if (store.hasRain(date)) store.setRain(date, false);
      }
    });
    if (!created) {
      actions.openToday();
      return;
    }
    const after = derive(store, date);
    ui.anim = {
      weekMinutesFrom: before.week.minutes,
      weekMinutesTo: after.week.minutes,
      totalFrom: before.total.minutes,
      totalTo: after.total.minutes,
      delta: Math.max(0, after.week.minutes - before.week.minutes),
    };
    announceBadges();
    render({ keepScroll: true });
    const { id, minutes } = created;
    toast(`${minutes} min banked`, {
      actionLabel: "Undo",
      duration: 5000,
      icon: "check",
      onAction: () => {
        mutate(() => store.deleteRun(id));
        render({ keepScroll: true });
        toast("Run removed", { duration: 1800 });
      },
    });
  },
  draftSetDate(date) {
    const today = todayKey();
    const draft = ui.draft;
    if (!draft || date > today) return;
    const existing = findRunOn(date);
    if (existing) {
      // the sheet always shows the day you point at: edit what is there
      const placeId = existing.placeId || draft.placeId;
      const site = existing.siteId ? store.siteMap().get(existing.siteId) : undefined;
      ui.draft = {
        date,
        minutes: String(existing.minutes),
        km: existing.km !== null ? String(existing.km) : "",
        kmOpen: existing.km !== null,
        placeId,
        siteId: site && site.placeId === placeId ? site.id : store.defaultSiteFor(placeId),
        note: existing.note,
        runId: existing.id,
      };
    } else {
      // empty day: keep what was typed, log it there instead
      ui.draft = { ...draft, date, runId: null };
    }
    ui.placeNew = { country: "", city: "", error: "" };
    render({ keepScroll: true });
  },
  draftSetKmOpen(open) {
    if (!ui.draft) return;
    ui.draft.kmOpen = open;
    render();
  },
  draftSave() {
    const draft = ui.draft;
    if (!draft) return;
    const minutes = parseInt(draft.minutes, 10);
    if (!Number.isFinite(minutes) || minutes < 1 || minutes > 1440) {
      toast("Minutes must be between 1 and 1440.");
      return;
    }
    if (!draft.placeId) {
      ui.placeOpen = true;
      render();
      return;
    }
    let km: number | null = null;
    if (draft.km.trim() !== "") {
      const parsed = parseFloat(draft.km.replace(",", "."));
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 200) {
        toast("Distance must be a number up to 200 km.");
        return;
      }
      km = Math.round(parsed * 100) / 100;
    }
    const note = draft.note.replace(/[\u0000-\u001f\u007f]/g, "").trim();
    if (note.length > LIMITS.noteLen) {
      toast(`A note is limited to ${LIMITS.noteLen} characters.`);
      return;
    }
    const before = derive(store, todayKey());
    const editing = draft.runId !== null;
    mutate(() => {
      if (draft.runId) store.updateRun(draft.runId, { date: draft.date, minutes, km, placeId: draft.placeId, siteId: draft.siteId, note });
      else store.addRun({ date: draft.date, minutes, km, placeId: draft.placeId, siteId: draft.siteId, note });
      if (store.hasRain(draft.date)) store.setRain(draft.date, false);
    });
    ui.draft = null; // a second tap on Save while the sheet slides out must not add a run twice
    const after = derive(store, todayKey());
    ui.anim = {
      weekMinutesFrom: before.week.minutes,
      weekMinutesTo: after.week.minutes,
      totalFrom: before.total.minutes,
      totalTo: after.total.minutes,
      delta: Math.max(0, after.week.minutes - before.week.minutes),
    };
    closeOverlayAnimated(() => {
      ui.placeOpen = false;
      announceBadges();
      render();
      toast(editing ? "Run updated" : `${minutes} min banked`, { duration: 2200, icon: "check" });
    });
  },
  draftDelete() {
    const draft = ui.draft;
    if (!draft?.runId) return;
    const id = draft.runId;
    mutate(() => store.deleteRun(id));
    ui.draft = null;
    closeOverlayAnimated(() => {
      ui.placeOpen = false;
      ui.siteOpen = false;
      render();
      toast("Run deleted", {
        actionLabel: "Undo",
        duration: 5000,
        onAction: () => {
          mutate(() => store.restoreRun(id));
          render({ keepScroll: true });
          toast("Run restored", { duration: 1800, icon: "check" });
        },
      });
    });
  },
  draftToggleRain() {
    const draft = ui.draft;
    if (!draft) return;
    const on = !store.hasRain(draft.date);
    mutate(() => store.setRain(draft.date, on));
    render({ keepScroll: true });
  },
  draftSelectPlace(id) {
    if (ui.draft) {
      ui.draft.placeId = id;
      ui.draft.siteId = store.defaultSiteFor(id);
    }
    ui.placeOpen = false;
    ui.siteOpen = false;
    render();
  },
  openPlacePicker() {
    ui.siteOpen = false;
    ui.placeOpen = true;
    ui.placeNew = { country: "", city: "", error: "" };
    render();
  },
  closePlacePicker() {
    ui.placeOpen = false;
    render();
  },
  placeNewSubmit() {
    const result = store.addPlace(ui.placeNew.country, ui.placeNew.city);
    if (!result.place) {
      ui.placeNew.error = result.error ?? "Country and city are both needed.";
      render();
      return;
    }
    if (ui.draft) {
      ui.draft.placeId = result.place.id;
      ui.draft.siteId = store.defaultSiteFor(result.place.id);
    }
    ui.placeNew = { country: "", city: "", error: "" };
    ui.placeOpen = false;
    render();
  },
  openSitePicker() {
    if (!ui.draft) return;
    if (!ui.draft.placeId) {
      ui.placeOpen = true;
      ui.placeNew = { country: "", city: "", error: "" };
      render();
      return;
    }
    ui.siteOpen = true;
    ui.siteNew = { name: "", error: "" };
    render();
  },
  closeSitePicker() {
    ui.siteOpen = false;
    render();
  },
  draftSelectSite(id) {
    if (!ui.draft) return;
    const site = id ? store.siteMap().get(id) : undefined;
    ui.draft.siteId = site && site.placeId === ui.draft.placeId ? site.id : "";
    ui.siteOpen = false;
    render();
  },
  siteNewSubmit() {
    const draft = ui.draft;
    if (!draft) return;
    const result = store.addSite(draft.placeId, ui.siteNew.name);
    if (!result.site) {
      ui.siteNew.error = result.error ?? "Give the site a name.";
      render();
      return;
    }
    draft.siteId = result.site.id;
    ui.siteNew = { name: "", error: "" };
    ui.siteOpen = false;
    render();
  },
  placeRemove(id) {
    const removed = store.removePlace(id);
    if (!removed) {
      toast("That place has runs attached.");
      return;
    }
    render();
  },
  toggleRainToday() {
    const date = todayKey();
    const on = !store.hasRain(date);
    mutate(() => store.setRain(date, on));
    render({ keepScroll: true });
    toast(on ? "Rain check set, streak safe" : "Rain check removed", on ? {
      actionLabel: "Undo",
      duration: 4000,
      onAction: () => {
        mutate(() => store.setRain(date, false));
        render({ keepScroll: true });
      },
    } : { duration: 2000 });
  },
  setGoal(next) {
    mutate(() => store.setSetting("goal_minutes", String(next)));
    render({ keepScroll: true });
  },
  setQuickChip(index, raw) {
    const clean = String(raw).trim();
    const parsed = parseInt(clean, 10);
    if (!/^\d{1,4}$/.test(clean) || !Number.isFinite(parsed) || parsed < 1 || parsed > 1440) {
      toast("Minutes must be between 1 and 1440.");
      render({ keepScroll: true });
      return;
    }
    const current = store.quickChips();
    if (index < 0 || index >= current.length) return;
    if (current.some((n, i) => i !== index && n === parsed)) {
      toast("Each chip needs a different number.");
      render({ keepScroll: true });
      return;
    }
    const next = current.slice();
    next[index] = parsed;
    next.sort((a, b) => a - b);
    mutate(() => store.setSetting("quick_chips", formatQuickChips(next)));
    render({ keepScroll: true });
  },
  async importFile(file) {
    if (file.size > LIMITS.bodyBytes) {
      toast("That file is too large to import.");
      return;
    }
    let text: string;
    try {
      text = await file.text();
    } catch {
      toast("Couldn't read that file.");
      return;
    }
    const result = parseImport(text, todayKey());
    if (!result.ok) {
      toast(result.error);
      return;
    }
    const payload = result.payload;
    let counts = { runs: 0, places: 0, sites: 0, rain: 0, settings: 0 };
    mutate(() => {
      counts = store.importData(payload);
    });
    announceBadges();
    render({ keepScroll: true });
    const parts: string[] = [];
    if (counts.runs) parts.push(`${counts.runs} run${counts.runs === 1 ? "" : "s"}`);
    if (counts.places) parts.push(`${counts.places} place${counts.places === 1 ? "" : "s"}`);
    if (counts.sites) parts.push(`${counts.sites} site${counts.sites === 1 ? "" : "s"}`);
    if (counts.rain) parts.push(`${counts.rain} rain check${counts.rain === 1 ? "" : "s"}`);
    if (counts.settings) parts.push(`${counts.settings} setting${counts.settings === 1 ? "" : "s"}`);
    const skipped = payload.skipped > 0 ? ` · ${payload.skipped} skipped` : "";
    const message = parts.length > 0 ? `Imported ${parts.join(", ")}${skipped}` : payload.skipped > 0 ? `Nothing imported · ${payload.skipped} skipped` : "Nothing new to import";
    toast(message, { duration: 3200, icon: parts.length > 0 ? "check" : undefined });
  },
  toggleEstimate() {
    const value = store.setting("show_estimate", "0") === "1" ? "0" : "1";
    mutate(() => store.setSetting("show_estimate", value));
    render({ keepScroll: true });
  },
  syncNow() {
    void sync.run();
    render({ keepScroll: true });
  },
  exportData() {
    downloadFile(`banked-${todayKey()}.json`, store.exportJson());
    toast("Export ready");
  },
  async eraseLocal() {
    if (!ui.eraseArmed) {
      ui.eraseArmed = true;
      render({ keepScroll: true });
      return;
    }
    ui.eraseArmed = false;
    sync.reset(); // an in-flight response must not write the erased data back
    ui.draft = null;
    ui.settingsOpen = false;
    clearLocalData();
    store.state = emptyState();
    await clearAuthKeyAndVault();
    render(); // only now is the key gone, so this paints the unlock screen
  },
  reenterKey() {
    ui.settingsOpen = false;
    ui.draft = null;
    ui.authError = "";
    void clearAuthKeyAndVault().then(() => render());
  },
  async unlock(key) {
    ui.authBusy = true;
    ui.authError = "";
    render();
    try {
      const ok = await checkKey(key);
      ui.authBusy = false;
      if (!ok) {
        ui.authError = "That key didn't work.";
        render();
        return;
      }
      setAuthKey(key);
      void requestPersistence();
      ui.authError = "";
      render();
      void sync.run();
    } catch {
      ui.authBusy = false;
      ui.authError = "Couldn't reach the server. Check the connection and try again.";
      render();
    }
  },
};

function render(opts: { keepScroll?: boolean } = {}): void {
  const today = todayKey();
  const ctx = makeCtx(today);
  const root = app();
  const scrollY = window.scrollY;

  if (!getAuthKey()) {
    document.body.classList.remove("no-scroll");
    root.replaceChildren(h("div", { class: "auth-wrap" }, renderAuth(ctx)));
    return;
  }

  const header = h(
    "header",
    { class: "top" },
    h("div", { class: "wordmark" }, "Banked", h("i", { class: "brand-dot" })),
    h("div", { class: "top-side" }, syncPill(ctx.ui.sync), h("button", { type: "button", class: "icon-btn", "aria-label": "Settings", onclick: () => actions.openSettings() }, icon("sliders", 22, 1.9))),
  );
  const view = ui.tab === "home" ? renderHome(ctx) : ui.tab === "calendar" ? renderCalendar(ctx) : renderBadges(ctx);
  view.dataset.tab = ui.tab;
  if (ui.anim) view.classList.add("just-saved");
  if (ui.tabDir) view.classList.add(`tab-in-${ui.tabDir}`);
  const dock = ui.tab === "home" ? h("button", { type: "button", class: "dock", onclick: () => actions.openToday() }, icon("plus", 20, 2.2), h("span", {}, "I just ran")) : null;
  const overlay = renderSheets(ctx);
  const reveal = ui.reveal ? renderReveal(ctx) : null;
  const nodes: HTMLElement[] = [header, view];
  if (dock) nodes.push(h("div", { class: "dock-scrim", "aria-hidden": "true" }), dock);
  nodes.push(renderTabbar(ctx));
  if (overlay) nodes.push(overlay);
  if (reveal) nodes.push(reveal);
  root.replaceChildren(...nodes);
  if (overlay) {
    const base = overlay.querySelector<HTMLElement>(".sheet-wrap:not(.on-top) .sheet");
    if (base) bindSheetDrag(base, () => actions.closeSheet());
    const top = overlay.querySelector<HTMLElement>(".sheet-wrap.on-top .sheet");
    if (top) bindSheetDrag(top, () => actions.closeSheet());
  }
  document.body.classList.toggle("no-scroll", !!overlay || !!reveal);

  if (ui.tab === "home") afterHome(ctx, view);

  ui.enter = false;
  ui.anim = null;
  ui.tabDir = null;
  ui.monthDir = null;

  if (opts.keepScroll) window.scrollTo(0, scrollY);
  else if (!overlay && !reveal) window.scrollTo(0, 0);
}

store.subscribe(() => {
  if (suspended) return;
  render({ keepScroll: true });
});
sync.subscribe((state) => {
  ui.sync = state;
  const pill = document.querySelector(".sync-pill");
  if (pill) pill.replaceWith(syncPill(state));
  const saveLine = document.querySelector(".savestate");
  if (saveLine && ui.tab === "home" && !ui.draft) saveLine.replaceWith(renderSaveState(makeCtx(todayKey())));
  if (ui.settingsOpen) render({ keepScroll: true });
});

/** Horizontal swipe: tabs anywhere on a view, months on the calendar grid. Touch and pen only. */
function bindSwipes(): void {
  const root = app();
  let start: { x: number; y: number; t: number; id: number; inCal: boolean; tab: Tab } | null = null;
  let horizontal = false;

  const currentView = (): HTMLElement | null => document.querySelector<HTMLElement>(".view");
  const resetView = (): void => {
    const v = currentView();
    if (!v) return;
    v.style.transition = "transform 0.24s cubic-bezier(0.32, 0.72, 0, 1)";
    v.style.transform = "";
    window.setTimeout(() => {
      if (v.isConnected) v.style.transition = "";
    }, 260);
  };

  root.addEventListener("pointerdown", (e: PointerEvent) => {
    if (e.pointerType === "mouse" || !e.isPrimary) return;
    if (document.querySelector(".overlay, .reveal")) return;
    const target = e.target as Element | null;
    if (target && target.closest("input, textarea, select, .cal-nav, .tabbar")) return;
    start = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, inCal: !!target?.closest(".cal-card"), tab: ui.tab };
    horizontal = false;
  });

  root.addEventListener(
    "pointermove",
    (e: PointerEvent) => {
      if (!start || e.pointerId !== start.id) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      if (!horizontal) {
        if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
        if (Math.abs(dx) <= Math.abs(dy) * 1.2) {
          start = null;
          return;
        }
        horizontal = true;
      }
      const v = currentView();
      if (v && !reducedMotion()) {
        const clamped = Math.max(-64, Math.min(64, dx * 0.32));
        v.style.transition = "none";
        v.style.transform = `translateX(${clamped}px)`;
      }
      if (e.cancelable) e.preventDefault();
    },
    { passive: false },
  );

  const finish = (e: PointerEvent, commit: boolean): void => {
    if (!start || e.pointerId !== start.id) return;
    const s = start;
    start = null;
    if (!horizontal) return;
    horizontal = false;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    const dt = performance.now() - s.t;
    resetView();
    if (!commit || Math.abs(dx) < 56 || Math.abs(dx) < Math.abs(dy) * 1.3 || dt > 900) return;
    const dir = dx < 0 ? "left" : "right";
    if (s.inCal && s.tab === "calendar" && ui.tab === "calendar") {
      const cur = todayKey().slice(0, 7);
      if (dir === "left") {
        const next = nextMonth(ui.month);
        if (next <= cur) actions.setMonth(next, "left");
      } else {
        actions.setMonth(prevMonth(ui.month), "right");
      }
      return;
    }
    const order: Tab[] = ["home", "calendar", "badges"];
    const i = order.indexOf(ui.tab);
    const j = dir === "left" ? i + 1 : i - 1;
    if (j < 0 || j >= order.length) return;
    actions.setTab(order[j], dir);
  };

  root.addEventListener("pointerup", (e: PointerEvent) => finish(e, true));
  root.addEventListener("pointercancel", (e: PointerEvent) => finish(e, false));
}

async function boot(): Promise<void> {
  store.load();
  const hadKey = await recoverAuthKey();
  let knownDay = todayKey();
  render();
  if (hadKey) void sync.run();

  bindSwipes();
  window.addEventListener("online", () => void sync.run());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    const now = todayKey();
    if (now !== knownDay) {
      const wasCurrent = ui.month === knownDay.slice(0, 7);
      knownDay = now;
      if (wasCurrent) ui.month = now.slice(0, 7);
      render({ keepScroll: true });
    }
    void sync.run();
  });
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }).catch(() => {
        /* offline shell unavailable; the app still works online */
      });
    });
  }
}

void boot();
