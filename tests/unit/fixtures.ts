import type { Place, RainCheck, Run, Site } from "../../src/shared/types.ts";

export const T = (date: string, minutes = 30, km: number | null = null, placeId = "p_makati", extra: Partial<Run> = {}): Run => ({
  id: `run-${date}-${minutes}`,
  date,
  minutes,
  km,
  placeId,
  siteId: "",
  note: "",
  deleted: 0,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
  ...extra,
});

export const S = (id: string, placeId: string, name: string, deleted: 0 | 1 = 0): Site => ({
  id,
  placeId,
  name,
  deleted,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
});

export const R = (date: string, deleted: 0 | 1 = 0): RainCheck => ({
  date,
  reason: "",
  deleted,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
});

export const P = (id: string, country: string, city: string, deleted: 0 | 1 = 0): Place => ({
  id,
  country,
  city,
  deleted,
  createdAt: 1_700_000_000_000,
  updatedAt: 1_700_000_000_000,
});
