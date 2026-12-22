import type { Derived, Store } from "./store.ts";
import type { SyncStatus } from "./sync.ts";

export type Tab = "home" | "calendar" | "badges";

export type Draft = {
  date: string;
  minutes: string;
  km: string;
  kmOpen: boolean;
  placeId: string;
  siteId: string;
  note: string;
  runId: string | null;
};

export type BadgeTarget =
  | { kind: "family"; key: string; threshold?: number }
  | { kind: "season"; year: number };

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
  siteOpen: boolean;
  siteNew: { name: string; error: string };
  settingsOpen: boolean;
  badge: BadgeTarget | null;
  passportOpen: boolean;
  yearbookYear: number | null;
  reveal: { ids: string[]; index: number } | null;
  enter: boolean;
  anim: Anim | null;
  tabDir: "left" | "right" | null;
  monthDir: "left" | "right" | null;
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
  setTab(tab: Tab, dir?: "left" | "right"): void;
  setMonth(key: string, dir?: "left" | "right"): void;
  openBadge(target: BadgeTarget): void;
  openPassport(): void;
  openYearbook(year: number): void;
  closeReveal(): void;
  exportYearbook(year: number): Promise<void>;
  quickBankToday(): void;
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
  openSitePicker(): void;
  closeSitePicker(): void;
  draftSelectSite(id: string): void;
  siteNewSubmit(): void;
  toggleRainToday(): void;
  setGoal(next: number): void;
  setQuickChip(index: number, raw: string): void;
  toggleEstimate(): void;
  importFile(file: File): Promise<void>;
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
