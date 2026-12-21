// Date helpers. Every date is a calendar day string (YYYY-MM-DD) and arithmetic runs on
// UTC-noon timestamps so daylight-saving changes can never shift a day.
const DAY = 86400000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function isValidDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

function toUtc(s: string): number {
  const [y, m, d] = s.split("-").map(Number);
  return Date.UTC(y, m - 1, d, 12);
}

function fromUtc(ms: number): string {
  const t = new Date(ms);
  const y = t.getUTCFullYear();
  const m = String(t.getUTCMonth() + 1).padStart(2, "0");
  const d = String(t.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseDate(s: string): Date {
  return new Date(toUtc(s));
}

export function addDays(s: string, n: number): string {
  return fromUtc(toUtc(s) + n * DAY);
}

export function diffDays(a: string, b: string): number {
  return Math.round((toUtc(a) - toUtc(b)) / DAY);
}

/** 1 = Monday ... 7 = Sunday */
export function weekday(s: string): number {
  const w = parseDate(s).getUTCDay();
  return w === 0 ? 7 : w;
}

/** Monday of the week containing s. */
export function weekStart(s: string): string {
  return addDays(s, 1 - weekday(s));
}

/** Monday..Friday of the week containing s. */
export function scheduledDays(s: string): string[] {
  const mon = weekStart(s);
  return [0, 1, 2, 3, 4].map((i) => addDays(mon, i));
}

/** ISO 8601 week key, e.g. 2026-W53: weeks belong to the year of their Thursday. */
export function weekKey(s: string): string {
  const thu = addDays(weekStart(s), 3);
  const year = thu.slice(0, 4);
  const week = Math.floor(diffDays(thu, `${year}-01-01`) / 7) + 1;
  return `${year}-W${String(week).padStart(2, "0")}`;
}

export function isoWeekNumber(s: string): number {
  const thu = addDays(weekStart(s), 3);
  return Math.floor(diffDays(thu, `${thu.slice(0, 4)}-01-01`) / 7) + 1;
}

/** Calendar date (YYYY-MM-DD) of an instant in a named IANA zone. */
export function dateInZone(nowMs: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(nowMs));
  const pick = (type: string): string => parts.find((p) => p.type === type)?.value ?? "";
  return `${pick("year")}-${pick("month")}-${pick("day")}`;
}

export function monthKey(s: string): string {
  return s.slice(0, 7);
}

export function monthStart(key: string): string {
  return `${key}-01`;
}

export function nextMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
}

export function prevMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function daysInMonth(key: string): number {
  const [y, m] = key.split("-").map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/**
 * Weeks of a month as Monday..Friday rows. Each row holds dates; dates outside the month
 * are null so the grid keeps its shape. Rows that would contain no day of the month are
 * dropped (a month can start on a Saturday: its first row is then the Monday after).
 */
export function monthWeekdayGrid(key: string): (string | null)[][] {
  const start = monthStart(key);
  const total = daysInMonth(key);
  const rows: (string | null)[][] = [];
  const last = addDays(start, total - 1);
  // walk back to the Monday of the first week
  let mon = weekStart(start);
  while (mon <= last) {
    const row: (string | null)[] = [];
    let any = false;
    for (let i = 0; i < 5; i++) {
      const d = addDays(mon, i);
      if (d >= start && d <= last) {
        row.push(d);
        any = true;
      } else {
        row.push(null);
      }
    }
    if (any) rows.push(row);
    mon = addDays(mon, 7);
  }
  return rows;
}

export function localDateOf(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthLabel(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}

export function weekdayShort(s: string): string {
  return WEEKDAYS[parseDate(s).getUTCDay()];
}

/** "Mon 21 Dec" */
export function dayLabel(s: string): string {
  const d = parseInt(s.slice(8, 10), 10);
  return `${weekdayShort(s)} ${d} ${MONTHS[parseInt(s.slice(5, 7), 10) - 1]}`;
}

export function relativeDayLabel(s: string, today: string): string {
  const delta = diffDays(s, today);
  if (delta === 0) return "Today";
  if (delta === -1) return "Yesterday";
  return dayLabel(s);
}
