import type { Ctx } from "../ctx.ts";
import { createRing, h, icon, type RingHandle } from "../ui.ts";
import { SEASON_THRESHOLD, badgeById, materialOfTier, type FamilyView } from "../../shared/badges.ts";
import { buildPassport } from "../../shared/passport.ts";
import { yearbooks } from "../../shared/yearbook.ts";
import { dayLabel } from "../../shared/dates.ts";
import { formatDuration } from "../../shared/stats.ts";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];

const UNITS: Record<string, [string, string]> = {
  runs: ["run", "runs"],
  weeks: ["week", "weeks"],
  countries: ["country", "countries"],
  days: ["day", "days"],
  times: ["time", "times"],
  checks: ["check", "checks"],
  sites: ["site", "sites"],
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

type MedalOpts = { fresh: boolean; locked: boolean; material: number | "season"; crown: boolean };

function medal(glyph: string, tier: string, opts: MedalOpts): HTMLElement {
  const mat = opts.material === "season" ? "mat-season" : `mat-${opts.material}`;
  return h(
    "span",
    { class: `medal ${mat}${opts.fresh ? " is-new" : ""}${opts.locked ? " is-locked" : ""}` },
    icon(glyph, 26, 1.9),
    tier ? h("span", { class: "medal-tier" }, tier) : null,
    opts.crown ? h("span", { class: "medal-crown" }, icon("crown", 11, 2.4)) : null,
  );
}

function cabinetRow(ctx: Ctx, family: FamilyView, fresh: Set<string>): HTMLElement {
  const earned = family.earnedCount;
  const total = family.tiers.length;
  const next = family.next;
  const prevThreshold = earned > 0 ? family.tiers[earned - 1].threshold : 0;
  const span = next ? next.threshold - prevThreshold : 1;
  const ratio = next ? Math.max(0, Math.min(1, (family.value - prevThreshold) / span)) : 1;
  const slots = h("div", { class: "cab-slots" });
  family.tiers.forEach((tier, i) => {
    const freshId = `${family.key}:${tier.threshold}`;
    const isEarned = tier.earned && tier.earnedDate !== null;
    slots.appendChild(
      h(
        "button",
        {
          type: "button",
          class: `slot${isEarned ? "" : " is-locked"}${fresh.has(freshId) ? " is-new" : ""}`,
          "aria-label": isEarned
            ? `${tier.title}, earned ${dateFmt(tier.earnedDate!)}`
            : `${tier.title}, locked, ${thresholdLabel(family.unit, tier.threshold)}`,
          title: isEarned ? `${tier.title} · ${dateFmt(tier.earnedDate!)}` : `${tier.title} · ${thresholdLabel(family.unit, tier.threshold)}`,
          onclick: () => ctx.actions.openBadge({ kind: "family", key: family.key, threshold: tier.threshold }),
        },
        medal(family.glyph, ROMAN[i], {
          fresh: fresh.has(freshId),
          locked: !isEarned,
          material: isEarned ? materialOfTier(i) : 0,
          crown: isEarned && family.crowned,
        }),
      ),
    );
  });
  return h(
    "article",
    { class: "card cabinet-row" },
    h(
      "button",
      { type: "button", class: "cab-head", "aria-label": `${family.title} badge details`, onclick: () => ctx.actions.openBadge({ kind: "family", key: family.key }) },
      h(
        "span",
        { class: "cab-text" },
        h("span", { class: "cab-title" }, family.title, family.crowned ? h("span", { class: "cab-crown" }, icon("crown", 14, 2.2)) : null),
        h("span", { class: "cab-sub" }, next ? `Level ${earned} of ${total} · next at ${thresholdLabel(family.unit, next.threshold)}` : `All ${total} tiers earned`),
      ),
      h("span", { class: "cab-value" }, tierLabel(family.unit, family.value)),
      icon("right", 16, 2),
    ),
    slots,
    h("div", { class: "bar" }, h("i", { style: { width: `${Math.round(ratio * 100)}%` } })),
    h(
      "div",
      { class: "fam-foot" },
      h("span", {}, next ? `${Math.round(ratio * 100)}% to tier ${ROMAN[earned] ?? earned + 1}` : "all tiers earned"),
      h("span", {}, next ? `${thresholdLabel(family.unit, Math.max(0, next.remaining))} to go` : "crowned"),
    ),
  );
}

function seasonRow(ctx: Ctx, fresh: Set<string>): HTMLElement {
  const set = ctx.derived.badges;
  const year = parseInt(ctx.derived.today.slice(0, 4), 10);
  const current = set.seasons.find((s) => s.year === year);
  const count = current?.count ?? 0;
  const ratio = Math.max(0, Math.min(1, count / SEASON_THRESHOLD));
  const slots = h("div", { class: "cab-slots" });
  const earned = set.seasons.filter((s) => s.earnedDate !== null).sort((a, b) => a.year - b.year);
  for (const season of earned) {
    slots.appendChild(
      h(
        "button",
        {
          type: "button",
          class: `slot${fresh.has(season.id) ? " is-new" : ""}`,
          "aria-label": `${season.title}, earned ${dateFmt(season.earnedDate!)}`,
          title: `${season.title} · ${dateFmt(season.earnedDate!)}`,
          onclick: () => ctx.actions.openBadge({ kind: "season", year: season.year }),
        },
        medal("star", String(season.year % 100), { fresh: fresh.has(season.id), locked: false, material: "season", crown: false }),
      ),
    );
  }
  if (!current?.earnedDate) {
    slots.appendChild(
      h(
        "button",
        {
          type: "button",
          class: "slot is-locked",
          "aria-label": `Season ${year}, ${count} of ${SEASON_THRESHOLD} runs`,
          title: `Season ${year} · ${count}/${SEASON_THRESHOLD} runs`,
          onclick: () => ctx.actions.openBadge({ kind: "season", year }),
        },
        medal("star", String(year % 100), { fresh: false, locked: true, material: "season", crown: false }),
      ),
    );
  }
  return h(
    "article",
    { class: "card cabinet-row" },
    h(
      "button",
      { type: "button", class: "cab-head", "aria-label": `Season ${year} badge details`, onclick: () => ctx.actions.openBadge({ kind: "season", year }) },
      h(
        "span",
        { class: "cab-text" },
        h("span", { class: "cab-title" }, `Season ${year}`, current?.earnedDate ? h("span", { class: "cab-crown" }, icon("star", 14, 2.2)) : null),
        h("span", { class: "cab-sub" }, current?.earnedDate ? "Earned. Kept forever." : `${SEASON_THRESHOLD} runs in a calendar year`),
      ),
      h("span", { class: "cab-value" }, `${count}/${SEASON_THRESHOLD}`),
      icon("right", 16, 2),
    ),
    slots,
    h("div", { class: "bar" }, h("i", { style: { width: `${Math.round(ratio * 100)}%` } })),
    h("div", { class: "fam-foot" }, h("span", {}, `${SEASON_THRESHOLD} runs a year`), h("span", {}, "one medallion per season, never removed")),
  );
}

export function renderBadges(ctx: Ctx): HTMLElement {
  const set = ctx.derived.badges;
  const fresh = new Set(ctx.ui.fresh);
  const totalTiers = set.families.reduce((sum, f) => sum + f.tiers.length, 0);
  const earnedCount = set.families.reduce((sum, f) => sum + f.earnedCount, 0) + set.seasons.filter((s) => s.earnedDate !== null).length;
  const pages = buildPassport(ctx.derived.runs, ctx.derived.places);
  const countries = pages.length;
  const cities = pages.reduce((n, p) => n + p.cities, 0);
  const stampRuns = pages.reduce((n, p) => n + p.runs, 0);

  const passportCard = h(
    "button",
    {
      type: "button",
      class: "passport-cover",
      "aria-label": `Passport, ${countries} countries, ${cities} cities`,
      onclick: () => ctx.actions.openPassport(),
    },
    h("span", { class: "passport-emblem" }, icon("globe", 22, 1.9)),
    h(
      "span",
      { class: "passport-cover-text" },
      h("span", { class: "passport-cover-title" }, "PASSPORT"),
      h(
        "span",
        { class: "passport-cover-sub" },
        countries === 0 ? "No stamps yet" : `${countries} ${countries === 1 ? "country" : "countries"} · ${cities} ${cities === 1 ? "city" : "cities"}`,
      ),
    ),
    h("span", { class: "passport-cover-side" }, `${stampRuns} run${stampRuns === 1 ? "" : "s"}`, icon("right", 16, 2)),
  );

  const cabinet = h("section", { class: "cabinet" });
  for (const family of set.families) cabinet.appendChild(cabinetRow(ctx, family, fresh));
  cabinet.appendChild(seasonRow(ctx, fresh));

  const ybs = yearbooks(ctx.derived.runs, ctx.derived.places, ctx.derived.rain, ctx.derived.today);
  const yearbookGrid = h("div", { class: "yearbook-grid" });
  for (const yb of ybs) {
    yearbookGrid.appendChild(
      h(
        "button",
        { type: "button", class: "card yearbook-card", "aria-label": `Yearbook ${yb.year}`, onclick: () => ctx.actions.openYearbook(yb.year) },
        h("span", { class: "yb-year" }, String(yb.year)),
        h("span", { class: "yb-main" }, formatDuration(yb.minutes)),
        h("span", { class: "yb-sub" }, `${yb.runs} run${yb.runs === 1 ? "" : "s"} · ${yb.countries} ${yb.countries === 1 ? "country" : "countries"}`),
      ),
    );
  }
  const yearbook =
    ybs.length > 0
      ? yearbookGrid
      : h("div", { class: "card empty" }, h("div", { class: "empty-title" }, "No yearbook yet"), h("div", { class: "empty-sub" }, "Your first run starts the yearbook."));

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
    passportCard,
    h("div", { class: "section-title" }, "Cabinet"),
    cabinet,
    h("div", { class: "section-title" }, "Yearbook"),
    yearbook,
  );
}

/* ---------- reveal overlay ---------- */

export function renderReveal(ctx: Ctx): HTMLElement | null {
  const reveal = ctx.ui.reveal;
  if (!reveal || reveal.ids.length === 0) return null;
  const info = badgeById(reveal.ids[Math.min(reveal.index, reveal.ids.length - 1)], ctx.derived.badges);
  if (!info) return null;
  const mat = info.material === 0 ? "mat-season" : `mat-${info.material}`;
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const el = h("i", { class: "reveal-spark" });
    el.style.setProperty("--i", String(i));
    return el;
  });
  const last = reveal.index >= reveal.ids.length - 1;
  return h(
    "div",
    {
      class: "reveal",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": `Badge earned: ${info.title}`,
      onclick: (e: Event) => {
        const target = e.target as HTMLElement | null;
        if (typeof e.target === "object" && target && target.classList.contains("reveal")) ctx.actions.closeReveal();
      },
    },
    h("div", { class: "reveal-rays", "aria-hidden": "true" }),
    h(
      "div",
      { class: "reveal-card" },
      h("div", { class: "reveal-kicker" }, reveal.ids.length > 1 ? `Badge earned · ${reveal.index + 1} of ${reveal.ids.length}` : "Badge earned"),
      h(
        "div",
        { class: "reveal-stage" },
        h("div", { class: "reveal-sparks", "aria-hidden": "true" }, sparks),
        h(
          "div",
          { class: `reveal-coin ${mat}` },
          icon(info.glyph, 72, 2),
          h("span", { class: "reveal-tier" }, info.tierLabel),
          info.crown ? h("span", { class: "reveal-crown" }, icon("crown", 20, 2.2)) : null,
        ),
      ),
      h("div", { class: "reveal-title" }, info.title),
      h("div", { class: "reveal-sub" }, `${info.familyTitle}${info.earnedDate ? ` · ${dateFmt(info.earnedDate)}` : ""}`),
      h("button", { type: "button", class: "primary reveal-btn", onclick: () => ctx.actions.closeReveal() }, last ? "Nice" : "Next"),
    ),
  );
}

/* ---------- detail sheets ---------- */

function sparks(count: number): HTMLElement[] {
  return Array.from({ length: count }, (_, i) => {
    const el = h("i", { class: "spark" });
    el.style.setProperty("--i", String(i));
    return el;
  });
}

function heroOrbit(glyph: string, tier: string, percent: number, earned: boolean, material: number | "season", crown: boolean): HTMLElement {
  const ring: RingHandle = createRing(172, 7, 0);
  requestAnimationFrame(() => requestAnimationFrame(() => ring.setPercent(percent)));
  const mat = material === "season" ? "mat-season" : `mat-${material}`;
  return h(
    "div",
    { class: `badge-orbit${earned ? " is-earned" : ""}` },
    ring.el,
    h(
      "div",
      { class: "badge-coin" },
      h("div", { class: `badge-medal ${mat}` }, icon(glyph, 46, 2.2)),
      tier ? h("span", { class: "badge-medal-tier" }, tier) : null,
      crown ? h("span", { class: "badge-crown" }, icon("crown", 16, 2.2)) : null,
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
  const selectedIndex = threshold !== undefined ? family.tiers.findIndex((t) => t.threshold === threshold) : -1;
  const selected = selectedIndex >= 0 ? family.tiers[selectedIndex] : undefined;
  const next = family.next;

  let percent: number;
  let material: number;
  let medalTier: string;
  let medalEarned: boolean;
  let kicker: string;
  let title: string;
  let earnedDate: string | null;
  let secondLabel: string;
  let secondValue: string;
  let footLeft: string;
  let footRight: string;

  if (selected) {
    const i = selectedIndex;
    const prev = i > 0 ? family.tiers[i - 1].threshold : 0;
    const span = Math.max(1, selected.threshold - prev);
    percent = selected.earned ? 100 : Math.round(Math.max(0, Math.min(1, (family.value - prev) / span)) * 100);
    material = materialOfTier(i);
    medalTier = ROMAN[i];
    medalEarned = selected.earned;
    kicker = `${family.title} · tier ${ROMAN[i]}`;
    title = selected.title;
    earnedDate = selected.earnedDate;
    secondLabel = "Tier goal";
    secondValue = thresholdLabel(family.unit, selected.threshold);
    footLeft = `${percent}% of tier ${ROMAN[i]}`;
    footRight = selected.earned ? "earned" : `${thresholdLabel(family.unit, Math.max(0, selected.threshold - family.value))} to go`;
  } else {
    const prevThreshold = earned > 0 ? family.tiers[earned - 1].threshold : 0;
    const span = next ? next.threshold - prevThreshold : 1;
    const ratio = next ? Math.max(0, Math.min(1, (family.value - prevThreshold) / span)) : 1;
    percent = Math.round(ratio * 100);
    material = earned > 0 ? materialOfTier(earned - 1) : 1;
    medalTier = earned > 0 ? ROMAN[earned - 1] : "";
    medalEarned = earned > 0;
    kicker = earned > 0 ? `${family.title} · tier ${ROMAN[earned - 1]} of ${ROMAN[total - 1]}` : `${family.title} · no tier yet`;
    title = family.title;
    earnedDate = earned > 0 ? family.tiers[earned - 1].earnedDate : null;
    secondLabel = next ? "Next tier" : "Top tier";
    secondValue = next ? thresholdLabel(family.unit, next.threshold) : "Reached";
    footLeft = next ? `${percent}% to tier ${ROMAN[earned] ?? earned + 1}` : "All tiers earned";
    footRight = next ? `${thresholdLabel(family.unit, Math.max(0, next.remaining))} to go` : family.crowned ? "crowned" : "complete";
  }

  const orbit = heroOrbit(family.glyph, medalTier, percent, medalEarned, material, medalEarned && family.crowned);

  const stats = h(
    "div",
    { class: "badge-stats" },
    h("div", { class: "badge-stat" }, h("span", { class: "badge-stat-label" }, "Now"), h("span", { class: "badge-stat-value" }, tierLabel(family.unit, family.value))),
    h("div", { class: "badge-stat" }, h("span", { class: "badge-stat-label" }, secondLabel), h("span", { class: "badge-stat-value" }, secondValue)),
  );

  const ladder = h("div", { class: "tier-ladder", role: "list" });
  family.tiers.forEach((tier, i) => {
    const state = tier.earned ? "earned" : next && tier.threshold === next.threshold ? "next" : "locked";
    const isSelected = selectedIndex === i;
    const row = h(
      "div",
      { class: `tier-row is-${state} mat-${materialOfTier(i)}${isSelected ? " is-selected" : ""}`, role: "listitem" },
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
      h("span", {}, footLeft),
      h("span", {}, footRight),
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

  const orbit = heroOrbit("star", String(year % 100), percent, earnedDate !== null, "season", false);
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
