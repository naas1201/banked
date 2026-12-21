import type { Derived, Store } from "./store.ts";
import type { SyncStatus } from "./sync.ts";

export type Tab = "home" | "calendar" | "badges";

export type Draft = {
  date: string;
  minutes: string;
  km: string;
  kmOpen: boolean;
  placeId: string;
  runId: string | null;
};

export type Anim = {
  weekMinutesFrom: number;
  weekMinutesTo: number;
  totalFrom: number;
  totalTo: number;
  delta: number;
};

export type Ui = {
  tab: Tab;
  month: string;
  draft: Draft | null;
  placeOpen: boolean;
  placeNew: { country: string; city: string; error: string };
  settingsOpen: boolean;
  enter: boolean;
  anim: Anim | null;
  fresh: string[];
  eraseArmed: boolean;
  authError: string;
  authBusy: boolean;
  sync: SyncStatus;
};

export type Actions = {
  openRun(date: string): void;
  openToday(): void;
  openSettings(): void;
  closeSheet(): void;
  setTab(tab: Tab): void;
  setMonth(key: string): void;
  draftSetDate(date: string): void;
  draftSetKmOpen(open: boolean): void;
  draftSave(): void;
  draftDelete(): void;
  draftToggleRain(): void;
  draftSelectPlace(id: string): void;
  openPlacePicker(): void;
  closePlacePicker(): void;
  placeNewSubmit(): void;
  placeRemove(id: string): void;
  toggleRainToday(): void;
  setGoal(next: number): void;
  toggleEstimate(): void;
  syncNow(): void;
  exportData(): void;
  eraseLocal(): void;
  unlock(key: string): Promise<void>;
  reenterKey(): void;
};

export type Ctx = {
  store: Store;
  derived: Derived;
  ui: Ui;
  actions: Actions;
};
