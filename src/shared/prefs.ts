/** Quick chips are four distinct whole minutes, 1..1440, stored as "a,b,c,d" in settings. */
export const DEFAULT_CHIPS: number[] = [30, 35, 40, 45];

export function parseQuickChips(raw: string | undefined): number[] {
  if (typeof raw !== "string") return [...DEFAULT_CHIPS];
  const parts = raw.split(",").map((p) => p.trim());
  if (parts.length !== 4) return [...DEFAULT_CHIPS];
  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d{1,4}$/.test(part)) return [...DEFAULT_CHIPS];
    const n = parseInt(part, 10);
    if (n < 1 || n > 1440) return [...DEFAULT_CHIPS];
    nums.push(n);
  }
  if (new Set(nums).size !== 4) return [...DEFAULT_CHIPS];
  return nums.sort((a, b) => a - b);
}

export function formatQuickChips(nums: number[]): string {
  return nums.join(",");
}
