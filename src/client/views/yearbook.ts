import type { Ctx } from "../ctx.ts";
import { SEASON_THRESHOLD } from "../../shared/badges.ts";
import { yearbooks } from "../../shared/yearbook.ts";
import { formatDuration } from "../../shared/stats.ts";
import { monthLabel } from "../../shared/dates.ts";
import { h, icon } from "../ui.ts";

export function renderYearbookSheet(ctx: Ctx): HTMLElement | null {
  const year = ctx.ui.yearbookYear;
  if (year === null) return null;
  const entry = yearbooks(ctx.derived.runs, ctx.derived.places, ctx.derived.rain, ctx.derived.today).find((y) => y.year === year);
  if (!entry) return null;
  const cell = (label: string, value: string): HTMLElement =>
    h("div", { class: "badge-stat" }, h("span", { class: "badge-stat-label" }, label), h("span", { class: "badge-stat-value" }, value));
  const stats = h(
    "div",
    { class: "badge-stats yb-stats" },
    cell("Runs", String(entry.runs)),
    cell("Measured km", entry.km > 0 ? entry.km.toFixed(1) : "0.0"),
    cell("Perfect weeks", String(entry.perfectWeeks)),
    cell("Countries", String(entry.countries)),
    cell("Cities", String(entry.cities)),
    cell("Longest streak", `${entry.longestStreak} days`),
  );
  const best = entry.bestMonth ? `${monthLabel(entry.bestMonth)} · ${formatDuration(entry.bestMonthMinutes)}` : "None yet";
  const remaining = Math.max(0, SEASON_THRESHOLD - entry.runs);
  return h(
    "div",
    { class: "sheet yearbook-sheet", role: "dialog", "aria-modal": "true", "aria-label": `Yearbook ${entry.year}` },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("span", { class: "sheet-spacer" }),
      h("div", { class: "sheet-title" }, h("div", { class: "sheet-title-main" }, "Yearbook")),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close yearbook", onclick: () => ctx.actions.closeSheet() }, icon("close", 20, 2)),
    ),
    h(
      "div",
      { class: "yb-hero" },
      h("div", { class: "yb-hero-year" }, String(entry.year)),
      h("div", { class: "eyebrow" }, "Minutes banked"),
      h("div", { class: "yb-hero-total" }, formatDuration(entry.minutes)),
      h("div", { class: "yb-hero-best" }, `Best month ${best}`),
    ),
    stats,
    h(
      "div",
      { class: `yb-season${entry.seasonEarned ? " is-earned" : ""}` },
      entry.seasonEarned ? "Season medal earned" : remaining > 0 ? `${remaining} more runs to the season medal` : "Season medal within reach",
    ),
    h(
      "button",
      { type: "button", class: "primary", id: "yb-download", onclick: () => void ctx.actions.exportYearbook(entry.year) },
      icon("download", 18, 2.1),
      " Download PNG",
    ),
  );
}
