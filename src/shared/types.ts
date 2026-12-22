export type Run = {
  id: string;
  date: string; // YYYY-MM-DD, owner's local date
  minutes: number;
  km: number | null; // measured only, never estimated
  placeId: string;
  siteId: string; // optional named jogging site inside placeId; "" = city-level stamp
  note: string;
  deleted: 0 | 1;
  createdAt: number;
  updatedAt: number;
};

export type Place = {
  id: string;
  country: string;
  city: string;
  deleted: 0 | 1;
  createdAt: number;
  updatedAt: number;
};

export type Site = {
  id: string;
  placeId: string;
  name: string;
  deleted: 0 | 1;
  createdAt: number;
  updatedAt: number;
};

export type RainCheck = {
  date: string; // one per weekday date
  reason: string;
  deleted: 0 | 1;
  createdAt: number;
  updatedAt: number;
};

export type Setting = {
  key: string;
  value: string;
  updatedAt: number;
};

export type ChangeSet = {
  runs: Run[];
  places: Place[];
  sites: Site[];
  rain: RainCheck[];
  settings: Setting[];
};

export type Cursors = { runs: number; places: number; sites: number; rain: number; settings: number };

export type SyncRequest = {
  since: Cursors;
  changes: ChangeSet;
};

export type SyncResponse = {
  serverTime: number;
  since: Cursors;
  changes: ChangeSet;
};

export type DirtySet = {
  runs: string[];
  places: string[];
  sites: string[];
  rain: string[];
  settings: string[];
};

export type LocalState = {
  runs: Run[];
  places: Place[];
  sites: Site[];
  rain: RainCheck[];
  settings: Record<string, string>;
  settingStamps: Record<string, number>;
  since: Cursors;
  lastSyncAt: number;
  dirty: DirtySet;
};

export const emptyChangeSet = (): ChangeSet => ({ runs: [], places: [], sites: [], rain: [], settings: [] });
export const zeroCursors = (): Cursors => ({ runs: 0, places: 0, sites: 0, rain: 0, settings: 0 });
export const emptyDirty = (): DirtySet => ({ runs: [], places: [], sites: [], rain: [], settings: [] });
export const emptyState = (): LocalState => ({
  runs: [],
  places: [],
  sites: [],
  rain: [],
  settings: {},
  settingStamps: {},
  since: zeroCursors(),
  lastSyncAt: 0,
  dirty: emptyDirty(),
});
