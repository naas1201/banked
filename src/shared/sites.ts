import { normalizePlaceName } from "./places.ts";

/** Trimmed single-spaced name, first letter of each word capitalised (same rule as places). */
export function normalizeSiteName(input: string): string | null {
  return normalizePlaceName(input);
}

/** Stable site id from its place and name, so two devices cannot create duplicates. */
export function siteIdFor(placeId: string, name: string): string {
  const clean = name.trim().replace(/\s+/g, " ").toLowerCase();
  const key = `${placeId}|${clean}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `s_${h.toString(16).padStart(8, "0")}`;
}
