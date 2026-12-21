import { emptyState } from "../shared/types.ts";
import { hasPendingChanges } from "../shared/sync.ts";
import { badgeTitle } from "../shared/badges.ts";
import { clearAuthKeyAndVault, clearLocalData, currentMonth, derive, getAuthKey, loadSeenBadges, recoverAuthKey, requestPersistence, saveSeenBadges, Store, setAuthKey, todayKey } from "./store.ts";
import { SyncEngine, type SyncStatus } from "./sync.ts";
import { checkKey } from "./api.ts";
import { animateSheetOut, bindSheetDrag, downloadFile, h, icon, reducedMotion, toast } from "./ui.ts";
import type { Actions, Ctx, Draft, Ui } from "./ctx.ts";
import { renderHome, afterHome, renderSaveState } from "./views/home.ts";
import { renderCalendar } from "./views/calendar.ts";
import { renderBadges } from "./views/badges.ts";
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
  settingsOpen: false,
  enter: false,
  anim: null,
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
  return {
    date,
    minutes: String(existing?.minutes ?? store.setting("last_minutes", "35")),
    km: existing?.km !== null && existing?.km !== undefined ? String(existing.km) : "",
    kmOpen: existing?.km !== null && existing?.km !== undefined,
    placeId,
    runId: existing?.id ?? null,
  };
}

function announceBadges(): void {
  const set = derive(store, todayKey()).badges;
  const seen = new Set(loadSeenBadges());
  const fresh = set.earnedIds.filter((id) => !seen.has(id));
  if (fresh.length === 0) return;
  ui.fresh = fresh;
  saveSeenBadges([...seen, ...fresh]);
  const label = fresh.length === 1 ? badgeTitle(fresh[0], set) : `${fresh.length} new badges`;
  window.setTimeout(() => toast(`Badge earned · ${label}`, { duration: 3200 }), 950);
}

const actions: Actions = {
  openRun(date) {
    ui.settingsOpen = false;
    ui.draft = draftFromRun(date);
    ui.placeOpen = false;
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
    ui.settingsOpen = true;
    ui.enter = true;
    ui.eraseArmed = false;
    render();
  },
  closeSheet() {
    if (ui.placeOpen) {
      ui.placeOpen = false;
      render();
      return;
    }
    closeOverlayAnimated(() => {
      ui.draft = null;
      ui.settingsOpen = false;
      ui.placeOpen = false;
      render();
    });
  },
  setTab(tab) {
    if (ui.tab === tab) return;
    ui.tab = tab;
    ui.draft = null;
    ui.settingsOpen = false;
    ui.placeOpen = false;
    const swap = (): void => render();
    const doc = document as Document & { startViewTransition?: (cb: () => void) => void };
    if (doc.startViewTransition && !reducedMotion()) doc.startViewTransition(swap);
    else swap();
  },
  setMonth(key) {
    if (key > todayKey().slice(0, 7)) return;
    ui.month = key;
    render({ keepScroll: true });
  },
  draftSetDate(date) {
    const today = todayKey();
    const draft = ui.draft;
    if (!draft || date > today) return;
    const existing = findRunOn(date);
    if (existing) {
      // the sheet always shows the day you point at: edit what is there
      ui.draft = {
        date,
        minutes: String(existing.minutes),
        km: existing.km !== null ? String(existing.km) : "",
        kmOpen: existing.km !== null,
        placeId: existing.placeId || draft.placeId,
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
    const before = derive(store, todayKey());
    const editing = draft.runId !== null;
    mutate(() => {
      if (draft.runId) store.updateRun(draft.runId, { date: draft.date, minutes, km, placeId: draft.placeId });
      else store.addRun({ date: draft.date, minutes, km, placeId: draft.placeId });
      if (store.hasRain(draft.date)) store.setRain(draft.date, false);
    });
    ui.draft = null;
    ui.placeOpen = false;
    const after = derive(store, todayKey());
    ui.anim = {
      weekMinutesFrom: before.week.minutes,
      weekMinutesTo: after.week.minutes,
      totalFrom: before.total.minutes,
      totalTo: after.total.minutes,
      delta: Math.max(0, after.week.minutes - before.week.minutes),
    };
    announceBadges();
    render();
    toast(editing ? "Run updated" : `${minutes} min banked`, { duration: 2200, icon: "check" });
  },
  draftDelete() {
    const draft = ui.draft;
    if (!draft?.runId) return;
    const id = draft.runId;
    mutate(() => store.deleteRun(id));
    ui.draft = null;
    render();
    toast("Run deleted", {
      actionLabel: "Undo",
      duration: 4000,
      onAction: () => {
        mutate(() => store.restoreRun(id));
        render({ keepScroll: true });
      },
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
    if (ui.draft) ui.draft.placeId = id;
    ui.placeOpen = false;
    render();
  },
  openPlacePicker() {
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
    if (ui.draft) ui.draft.placeId = result.place.id;
    ui.placeNew = { country: "", city: "", error: "" };
    ui.placeOpen = false;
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
  const dock = ui.tab === "home" ? h("button", { type: "button", class: "dock", onclick: () => actions.openToday() }, icon("plus", 20, 2.2), h("span", {}, "I just ran")) : null;
  const overlay = renderSheets(ctx);
  const nodes: HTMLElement[] = [header, view];
  if (dock) nodes.push(h("div", { class: "dock-scrim", "aria-hidden": "true" }), dock);
  nodes.push(renderTabbar(ctx));
  if (overlay) nodes.push(overlay);
  root.replaceChildren(...nodes);
  if (overlay) {
    const base = overlay.querySelector<HTMLElement>(".sheet-wrap:not(.on-top) .sheet");
    if (base) bindSheetDrag(base, () => actions.closeSheet());
    const top = overlay.querySelector<HTMLElement>(".sheet-wrap.on-top .sheet");
    if (top) bindSheetDrag(top, () => actions.closeSheet());
  }
  document.body.classList.toggle("no-scroll", !!overlay);

  if (ui.tab === "home") afterHome(ctx, view);

  ui.enter = false;
  ui.anim = null;

  if (opts.keepScroll) window.scrollTo(0, scrollY);
  else if (!overlay) window.scrollTo(0, 0);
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

async function boot(): Promise<void> {
  store.load();
  const hadKey = await recoverAuthKey();
  let knownDay = todayKey();
  render();
  if (hadKey) void sync.run();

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
