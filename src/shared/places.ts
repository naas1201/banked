import { cleanText, LIMITS } from "./validate.ts";

/** Normalized display name: trimmed, single spaces, first letter of each word capitalised. */
export function normalizePlaceName(input: string): string | null {
  const clean = cleanText(input, LIMITS.nameLen, 1);
  if (!clean) return null;
  return clean
    .split(" ")
    .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w))
    .join(" ");
}

/** Stable place id derived from country+city so two devices cannot create duplicates. */
export function placeId(country: string, city: string): string {
  const key = `${country.toLowerCase()}|${city.toLowerCase()}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `p_${h.toString(16).padStart(8, "0")}`;
}
