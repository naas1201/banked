import type { Place, Run, Site } from "./types.ts";

/**
 * A stamp is one jogging site inside a city once named, or the city itself for runs without
 * a live site. Site stamps key `placeId:siteId`, city-level stamps keep `placeId`.
 */
export type PassportStamp = {
  key: string;
  placeId: string;
  siteId?: string;
  siteName?: string;
  city: string;
  country: string;
  runs: number;
  minutes: number;
  km: number;
  firstDate: string;
  lastDate: string;
};

export type PassportPage = {
  country: string;
  stamps: PassportStamp[];
  runs: number;
  minutes: number;
  /** Unique cities on the page (a city with several sites is still one city). */
  cities: number;
  firstDate: string;
  lastDate: string;
};

export type StampRef = { placeId: string; siteId?: string };

export function stampKeyOf(ref: StampRef): string {
  return ref.siteId ? `${ref.placeId}:${ref.siteId}` : ref.placeId;
}

export function buildPassport(runs: Run[], places: Place[], sites: Site[] = []): PassportPage[] {
  const byId = new Map<string, Place>();
  for (const p of places) if (!p.deleted) byId.set(p.id, p);
  const siteById = new Map<string, Site>();
  for (const s of sites) if (!s.deleted) siteById.set(s.id, s);
  const stamps = new Map<string, PassportStamp>();
  for (const r of runs) {
    if (r.deleted) continue;
    const place = byId.get(r.placeId);
    if (!place) continue;
    const site = r.siteId ? siteById.get(r.siteId) : undefined;
    const validSite = site && site.placeId === r.placeId ? site : undefined;
    const key = stampKeyOf({ placeId: r.placeId, siteId: validSite?.id });
    let stamp = stamps.get(key);
    if (!stamp) {
      stamp = {
        key,
        placeId: place.id,
        ...(validSite ? { siteId: validSite.id, siteName: validSite.name } : {}),
        city: place.city,
        country: place.country,
        runs: 0,
        minutes: 0,
        km: 0,
        firstDate: r.date,
        lastDate: r.date,
      };
      stamps.set(key, stamp);
    }
    stamp.runs += 1;
    stamp.minutes += r.minutes;
    if (r.km !== null) stamp.km += r.km;
    if (r.date < stamp.firstDate) stamp.firstDate = r.date;
    if (r.date > stamp.lastDate) stamp.lastDate = r.date;
  }
  const pages = new Map<string, PassportPage>();
  for (const stamp of stamps.values()) {
    stamp.km = Math.round(stamp.km * 100) / 100;
    let page = pages.get(stamp.country);
    if (!page) {
      page = {
        country: stamp.country,
        stamps: [],
        runs: 0,
        minutes: 0,
        cities: 0,
        firstDate: stamp.firstDate,
        lastDate: stamp.lastDate,
      };
      pages.set(stamp.country, page);
    }
    page.stamps.push(stamp);
    page.runs += stamp.runs;
    page.minutes += stamp.minutes;
    if (stamp.firstDate < page.firstDate) page.firstDate = stamp.firstDate;
    if (stamp.lastDate > page.lastDate) page.lastDate = stamp.lastDate;
  }
  const out = [...pages.values()];
  for (const page of out) {
    page.stamps.sort((a, b) =>
      a.firstDate < b.firstDate ? -1 : a.firstDate > b.firstDate ? 1 : a.city < b.city ? -1 : a.city > b.city ? 1 : (a.siteName ?? "") < (b.siteName ?? "") ? -1 : 1,
    );
    page.cities = new Set(page.stamps.map((s) => s.placeId)).size;
  }
  out.sort((a, b) => (a.firstDate < b.firstDate ? -1 : a.firstDate > b.firstDate ? 1 : a.country < b.country ? -1 : 1));
  return out;
}
