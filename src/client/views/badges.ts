import type { Ctx } from "../ctx.ts";
import { h, icon } from "../ui.ts";
import { SEASON_THRESHOLD } from "../../shared/badges.ts";
import { monthLabel } from "../../shared/dates.ts";
import { formatDuration } from "../../shared/stats.ts";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

const UNITS: Record<string, [string, string]> = {
  runs: ["run", "runs"],
  weeks: ["week", "weeks"],
  countries: ["country", "countries"],
};

function pluralUnit(unit: string, n: number): string {
  const pair = UNITS[unit] ?? [unit, unit];
  return n === 1 ? pair[0] : pair[1];
}

function tierLabel(unit: string, value: number): string {
  if (unit === "min") return formatDuration(value);
  if (unit === "km") return `${Math.round(value * 10) / 10} km`;
  const n = Math.floor(value);
  return `${n} ${pluralUnit(unit, n)}`;
}

function thresholdLabel(unit: string, value: number): string {
  if (unit === "min") return formatDuration(value);
  if (unit === "km") return `${Math.max(0, Math.round(value * 10) / 10)} km`;
  if (unit === "weeks") return `${value} perfect ${pluralUnit(unit, value)}`;
  return `${value} ${pluralUnit(unit, value)}`;
}

function medallion(glyph: string, tier: string, fresh: boolean): HTMLElement {
  return h(
    "div",
    { class: `medal${fresh ? " is-new" : ""}` },
    icon(glyph, 26, 1.9),
    tier ? h("span", { class: "medal-tier" }, tier) : null,
  );
}

export function renderBadges(ctx: Ctx): HTMLElement {
  const set = ctx.derived.badges;
  const fresh = new Set(ctx.ui.fresh);

  const shelfItems: { id: string; title: string; glyph: string; tier: string; date: string; year?: number }[] = [];
  for (const family of set.families) {
    family.tiers.forEach((tier, i) => {
      if (!tier.earned || !tier.earnedDate) return;
      shelfItems.push({
        id: `${family.key}:${tier.threshold}`,
        title: tier.title,
        glyph: family.glyph,
        tier: ROMAN[i],
        date: tier.earnedDate,
      });
    });
  }
  for (const season of set.seasons) {
    if (!season.earnedDate) continue;
    shelfItems.push({ id: season.id, title: season.title, glyph: "star", tier: String(season.year % 100), date: season.earnedDate, year: season.year });
  }
  shelfItems.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const earnedCount = shelfItems.length;
  const totalTiers = set.families.reduce((sum, f) => sum + f.tiers.length, 0);

  const shelf = h("section", { class: "shelf" });
  if (shelfItems.length === 0) {
    shelf.appendChild(
      h("div", { class: "card empty" }, h("div", { class: "empty-title" }, "No badges yet"), h("div", { class: "empty-sub" }, "Your first run earns First Step.")),
    );
  } else {
    const grid = h("div", { class: "shelf-grid" });
    for (const item of shelfItems) {
      grid.appendChild(
        h(
          "div",
          { class: "shelf-item" },
          medallion(item.glyph, item.tier, fresh.has(item.id)),
          h("div", { class: "shelf-title" }, item.title),
          h("div", { class: "shelf-date" }, monthLabel(item.date.slice(0, 7))),
        ),
      );
    }
    shelf.appendChild(grid);
  }

  const progress = h("section", { class: "families" });
  for (const family of set.families) {
    const earned = family.earnedCount;
    const prevThreshold = earned > 0 ? family.tiers[earned - 1].threshold : 0;
    const next = family.next;
    const span = next ? next.threshold - prevThreshold : 1;
    const ratio = next ? Math.max(0, Math.min(1, (family.value - prevThreshold) / span)) : 1;
    const card = h(
      "div",
      { class: "card fam" },
      h(
        "div",
        { class: "fam-head" },
        medallion(family.glyph, earned > 0 ? String(earned) : "", false),
        h(
          "div",
          { class: "fam-text" },
          h("div", { class: "fam-title" }, family.title),
          h(
            "div",
            { class: "fam-sub" },
            next
              ? `Level ${earned} of ${family.tiers.length} · next at ${thresholdLabel(family.unit, next.threshold)}`
              : `All ${family.tiers.length} tiers earned`,
          ),
        ),
        h("div", { class: "fam-value" }, tierLabel(family.unit, family.value)),
      ),
      h(
        "div",
        { class: "bar" },
        h("i", { style: { width: `${Math.round(ratio * 100)}%` } }),
      ),
      h(
        "div",
        { class: "fam-foot" },
        h("span", {}, `${Math.round(ratio * 100)}% to level ${earned + 1}`),
        h("span", {}, next ? `${thresholdLabel(family.unit, Math.max(0, next.threshold - family.value))} to go` : "complete"),
      ),
    );
    progress.appendChild(card);
  }

  const seasonCard = (() => {
    const year = parseInt(ctx.derived.today.slice(0, 4), 10);
    const current = set.seasons.find((s) => s.year === year);
    const count = current?.count ?? 0;
    const ratio = Math.min(1, count / SEASON_THRESHOLD);
    return h(
      "div",
      { class: "card fam season-card" },
      h(
        "div",
        { class: "fam-head" },
        medallion("star", String(year % 100), false),
        h(
          "div",
          { class: "fam-text" },
          h("div", { class: "fam-title" }, `Season ${year}`),
          h("div", { class: "fam-sub" }, current?.earnedDate ? "Earned. Kept forever." : `${SEASON_THRESHOLD} runs in a calendar year`),
        ),
        h("div", { class: "fam-value" }, `${count}/${SEASON_THRESHOLD}`),
      ),
      h("div", { class: "bar" }, h("i", { style: { width: `${Math.round(ratio * 100)}%` } })),
      h("div", { class: "fam-foot" }, h("span", {}, `${SEASON_THRESHOLD} runs a year`), h("span", {}, "one medallion per season, never removed")),
    );
  })();

  return h(
    "main",
    { class: "view" },
    h(
      "section",
      { class: "card badge-head" },
      h("div", { class: "badge-count" }, String(earnedCount)),
      h(
        "div",
        { class: "badge-copy" },
        earnedCount === 1 ? "badge earned" : "badges earned",
        h("span", { class: "badge-copy-sub" }, `of ${totalTiers} career tiers, plus a medal per season`),
      ),
    ),
    h("div", { class: "section-title" }, shelfItems.length ? "Earned" : "Shelf"),
    shelf,
    h("div", { class: "section-title" }, "Next up"),
    progress,
    seasonCard,
  );
}
