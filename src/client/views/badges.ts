import type { Ctx } from "../ctx.ts";
import { createRing, h, icon, type RingHandle } from "../ui.ts";
import { SEASON_THRESHOLD, type FamilyView } from "../../shared/badges.ts";
import { dayLabel, monthLabel } from "../../shared/dates.ts";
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

function dateFmt(date: string): string {
  return `${dayLabel(date)} ${date.slice(0, 4)}`;
}

function medallion(glyph: string, tier: string, fresh: boolean): HTMLElement {
  return h(
    "span",
    { class: `medal${fresh ? " is-new" : ""}` },
    icon(glyph, 26, 1.9),
    tier ? h("span", { class: "medal-tier" }, tier) : null,
  );
}

type ShelfItem = { id: string; title: string; glyph: string; tier: string; date: string; familyKey?: string; threshold?: number; year?: number };

export function renderBadges(ctx: Ctx): HTMLElement {
  const set = ctx.derived.badges;
  const fresh = new Set(ctx.ui.fresh);

  const shelfItems: ShelfItem[] = [];
  for (const family of set.families) {
    family.tiers.forEach((tier, i) => {
      if (!tier.earned || !tier.earnedDate) return;
      shelfItems.push({
        id: `${family.key}:${tier.threshold}`,
        title: tier.title,
        glyph: family.glyph,
        tier: ROMAN[i],
        date: tier.earnedDate,
        familyKey: family.key,
        threshold: tier.threshold,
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
      const target = item.year !== undefined
        ? { kind: "season" as const, year: item.year }
        : { kind: "family" as const, key: item.familyKey!, threshold: item.threshold };
      grid.appendChild(
        h(
          "button",
          {
            type: "button",
            class: "shelf-item",
            "aria-label": `${item.title}, earned ${monthLabel(item.date.slice(0, 7))}`,
            onclick: () => ctx.actions.openBadge(target),
          },
          medallion(item.glyph, item.tier, fresh.has(item.id)),
          h("span", { class: "shelf-title" }, item.title),
          h("span", { class: "shelf-date" }, monthLabel(item.date.slice(0, 7))),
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
      "button",
      {
        type: "button",
        class: "card fam fam-btn",
        "aria-label": `${family.title} badge details`,
        onclick: () => ctx.actions.openBadge({ kind: "family", key: family.key }),
      },
      h(
        "span",
        { class: "fam-head" },
        medallion(family.glyph, earned > 0 ? String(earned) : "", false),
        h(
          "span",
          { class: "fam-text" },
          h("span", { class: "fam-title" }, family.title),
          h(
            "span",
            { class: "fam-sub" },
            next
              ? `Level ${earned} of ${family.tiers.length} · next at ${thresholdLabel(family.unit, next.threshold)}`
              : `All ${family.tiers.length} tiers earned`,
          ),
        ),
        h("span", { class: "fam-value" }, tierLabel(family.unit, family.value)),
        icon("right", 16, 2),
      ),
      h("span", { class: "bar" }, h("i", { style: { width: `${Math.round(ratio * 100)}%` } })),
      h(
        "span",
        { class: "fam-foot" },
        h("span", {}, `${Math.round(ratio * 100)}% to level ${earned + 1}`),
        h("span", {}, next ? `${thresholdLabel(family.unit, Math.max(0, next.threshold - family.value))} to go` : "complete"),
      ),
    );
    progress.appendChild(card);
  }

  const year = parseInt(ctx.derived.today.slice(0, 4), 10);
  const current = set.seasons.find((s) => s.year === year);
  const count = current?.count ?? 0;
  const ratio = Math.min(1, count / SEASON_THRESHOLD);
  const seasonCard = h(
    "button",
    {
      type: "button",
      class: "card fam fam-btn season-card",
      "aria-label": `Season ${year} badge details`,
      onclick: () => ctx.actions.openBadge({ kind: "season", year }),
    },
    h(
      "span",
      { class: "fam-head" },
      medallion("star", String(year % 100), false),
      h(
        "span",
        { class: "fam-text" },
        h("span", { class: "fam-title" }, `Season ${year}`),
        h("span", { class: "fam-sub" }, current?.earnedDate ? "Earned. Kept forever." : `${SEASON_THRESHOLD} runs in a calendar year`),
      ),
      h("span", { class: "fam-value" }, `${count}/${SEASON_THRESHOLD}`),
      icon("right", 16, 2),
    ),
    h("span", { class: "bar" }, h("i", { style: { width: `${Math.round(ratio * 100)}%` } })),
    h("span", { class: "fam-foot" }, h("span", {}, `${SEASON_THRESHOLD} runs a year`), h("span", {}, "one medallion per season, never removed")),
  );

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

function sparks(count: number): HTMLElement[] {
  return Array.from({ length: count }, (_, i) => {
    const el = h("i", { class: "spark" });
    el.style.setProperty("--i", String(i));
    return el;
  });
}

function heroOrbit(glyph: string, tier: string, percent: number, earned: boolean): HTMLElement {
  const ring: RingHandle = createRing(172, 7, 0);
  requestAnimationFrame(() => requestAnimationFrame(() => ring.setPercent(percent)));
  return h(
    "div",
    { class: `badge-orbit${earned ? " is-earned" : ""}` },
    ring.el,
    h(
      "div",
      { class: "badge-coin" },
      h("div", { class: "badge-medal" }, icon(glyph, 44, 1.7)),
      tier ? h("span", { class: "badge-medal-tier" }, tier) : null,
    ),
    earned ? h("div", { class: "sparks", "aria-hidden": "true" }, sparks(10)) : null,
  );
}

function sheetShell(ctx: Ctx, label: string, ...children: HTMLElement[]): HTMLElement {
  return h(
    "div",
    { class: "sheet badge-sheet", role: "dialog", "aria-modal": "true", "aria-label": label },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("span", { class: "sheet-spacer" }),
      h("div", { class: "sheet-title" }, h("div", { class: "sheet-title-main" }, "Badge")),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close badge", onclick: () => ctx.actions.closeSheet() }, icon("close", 20, 2)),
    ),
    ...children,
  );
}

function familySheet(ctx: Ctx, family: FamilyView, threshold?: number): HTMLElement {
  const total = family.tiers.length;
  const earned = family.earnedCount;
  const selected = threshold !== undefined ? family.tiers.find((t) => t.threshold === threshold) : undefined;
  const next = family.next;
  const prevThreshold = earned > 0 ? family.tiers[earned - 1].threshold : 0;
  const span = next ? next.threshold - prevThreshold : 1;
  const ratio = next ? Math.max(0, Math.min(1, (family.value - prevThreshold) / span)) : 1;
  const percent = Math.round(ratio * 100);
  const medalTier = earned > 0 ? ROMAN[earned - 1] : "";
  const kicker = selected
    ? `${family.title} · tier ${ROMAN[family.tiers.indexOf(selected)]}`
    : earned > 0
      ? `${family.title} · tier ${ROMAN[earned - 1]} of ${ROMAN[total - 1]}`
      : `${family.title} · no tier yet`;
  const title = selected ? selected.title : family.title;
  const earnedDate = selected ? selected.earnedDate : (earned > 0 ? family.tiers[earned - 1].earnedDate : null);

  const orbit = heroOrbit(family.glyph, medalTier, percent, earned > 0);

  const stats = h(
    "div",
    { class: "badge-stats" },
    h("div", { class: "badge-stat" }, h("span", { class: "badge-stat-label" }, "Now"), h("span", { class: "badge-stat-value" }, tierLabel(family.unit, family.value))),
    h(
      "div",
      { class: "badge-stat" },
      h("span", { class: "badge-stat-label" }, next ? "Next tier" : "Top tier"),
      h("span", { class: "badge-stat-value" }, next ? thresholdLabel(family.unit, next.threshold) : "Reached"),
    ),
  );

  const ladder = h("div", { class: "tier-ladder", role: "list" });
  family.tiers.forEach((tier, i) => {
    const state = tier.earned ? "earned" : next && tier.threshold === next.threshold ? "next" : "locked";
    const isSelected = threshold !== undefined && tier.threshold === threshold;
    const row = h(
      "div",
      { class: `tier-row is-${state}${isSelected ? " is-selected" : ""}`, role: "listitem" },
      h("span", { class: "tier-num" }, tier.earned ? icon("check", 13, 2.6) : ROMAN[i]),
      h(
        "span",
        { class: "tier-main" },
        h("span", { class: "tier-name" }, tier.title),
        h("span", { class: "tier-req" }, thresholdLabel(family.unit, tier.threshold)),
      ),
      h(
        "span",
        { class: "tier-side" },
        tier.earned && tier.earnedDate
          ? dateFmt(tier.earnedDate)
          : state === "next" && family.next
            ? `${thresholdLabel(family.unit, Math.max(0, family.next.remaining))} to go`
            : icon("lock", 14, 2),
      ),
    );
    row.style.animationDelay = `${0.05 + i * 0.045}s`;
    ladder.appendChild(row);
  });

  return sheetShell(
    ctx,
    `${title} badge`,
    orbit,
    h(
      "div",
      { class: "badge-hero-copy" },
      h("div", { class: "eyebrow" }, kicker),
      h("div", { class: "badge-sheet-title" }, title),
      h("div", { class: "badge-sheet-blurb" }, family.blurb),
      earnedDate ? h("div", { class: "badge-earned" }, icon("check", 14, 2.8), `Earned ${dateFmt(earnedDate)}`) : null,
    ),
    stats,
    h("div", { class: "badge-progress" }, h("div", { class: "bar" }, h("i", { style: { width: `${percent}%` } }))),
    h(
      "div",
      { class: "fam-foot" },
      h("span", {}, next ? `${percent}% to tier ${ROMAN[earned] ?? earned + 1}` : "All tiers earned"),
      h("span", {}, next ? `${thresholdLabel(family.unit, Math.max(0, next.remaining))} to go` : "complete"),
    ),
    h("div", { class: "section-title tight" }, "Tiers"),
    ladder,
  );
}

function seasonSheet(ctx: Ctx, year: number): HTMLElement {
  const set = ctx.derived.badges;
  const season = set.seasons.find((s) => s.year === year);
  const count = season?.count ?? ctx.derived.runs.filter((r) => parseInt(r.date.slice(0, 4), 10) === year).length;
  const earnedDate = season?.earnedDate ?? null;
  const ratio = Math.max(0, Math.min(1, count / SEASON_THRESHOLD));
  const percent = Math.round(ratio * 100);
  const title = `Season ${year}`;

  const orbit = heroOrbit("star", String(year % 100), percent, earnedDate !== null);
  const stats = h(
    "div",
    { class: "badge-stats" },
    h("div", { class: "badge-stat" }, h("span", { class: "badge-stat-label" }, `Runs in ${year}`), h("span", { class: "badge-stat-value" }, String(count))),
    h("div", { class: "badge-stat" }, h("span", { class: "badge-stat-label" }, "Season goal"), h("span", { class: "badge-stat-value" }, `${SEASON_THRESHOLD} runs`)),
  );

  return sheetShell(
    ctx,
    `${title} badge`,
    orbit,
    h(
      "div",
      { class: "badge-hero-copy" },
      h("div", { class: "eyebrow" }, year === parseInt(ctx.derived.today.slice(0, 4), 10) ? "This season" : "Season medal"),
      h("div", { class: "badge-sheet-title" }, title),
      h("div", { class: "badge-sheet-blurb" }, `${SEASON_THRESHOLD} runs in a calendar year. One medallion per season.`),
      earnedDate ? h("div", { class: "badge-earned" }, icon("check", 14, 2.8), `Earned ${dateFmt(earnedDate)}`) : null,
    ),
    stats,
    h("div", { class: "badge-progress" }, h("div", { class: "bar" }, h("i", { style: { width: `${percent}%` } }))),
    h(
      "div",
      { class: "fam-foot" },
      h("span", {}, `${percent}% of ${SEASON_THRESHOLD} runs`),
      h("span", {}, earnedDate ? "earned" : `${SEASON_THRESHOLD - count} runs to go`),
    ),
  );
}

export function renderBadgeSheet(ctx: Ctx): HTMLElement | null {
  const target = ctx.ui.badge;
  if (!target) return null;
  if (target.kind === "season") return seasonSheet(ctx, target.year);
  const family = ctx.derived.badges.families.find((f) => f.key === target.key);
  if (!family) return null;
  return familySheet(ctx, family, target.threshold);
}
