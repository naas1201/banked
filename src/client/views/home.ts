import type { Ctx } from "../ctx.ts";
import { agoText, animateNumber, createRing, h, icon, reducedMotion } from "../ui.ts";
import { estimateKm, formatDuration, medianPace } from "../../shared/stats.ts";
import { dayLabel, relativeDayLabel, weekday } from "../../shared/dates.ts";

const LEDGER_DAYS = ["M", "T", "W", "T", "F"];
const LEDGER_TITLES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

/** Mon-Fri streak, readable at a glance: one column per scheduled weekday. */
function weekLedger(ctx: Ctx): HTMLElement {
  const row = h("div", { class: "ledger", "aria-label": "weekdays this week" });
  ctx.derived.week.dots.forEach((state, i) => {
    row.appendChild(
      h(
        "div",
        { class: `ledger-col is-${state}`, title: `${LEDGER_TITLES[i]}: ${state === "run" ? "ran" : state === "rain" ? "rain check" : state === "future" ? "upcoming" : "open"}` },
        h("span", { class: "ledger-day" }, LEDGER_DAYS[i]),
        h("span", { class: "ledger-mark" }),
      ),
    );
  });
  return row;
}

function hero(ctx: Ctx): HTMLElement {
  const { week, streak } = ctx.derived;
  const goal = ctx.store.goalMinutes();
  const remaining = Math.max(0, goal - week.minutes);
  const anim = ctx.ui.anim;
  const fromPercent = anim ? Math.min(100, Math.round((anim.weekMinutesFrom / goal) * 100)) : week.percent;
  const ring = createRing(208, 14, fromPercent);
  const num = h("div", { class: "hero-num", id: "hero-num" }, String(week.minutes));
  const center = h(
    "div",
    { class: "ring-center" },
    num,
    h("div", { class: "hero-unit" }, "min this week"),
    weekLedger(ctx),
  );
  const wrap = h("div", { class: "ring-wrap" }, ring.el, center);
  if (anim) requestAnimationFrame(() => requestAnimationFrame(() => ring.setPercent(week.percent)));

  const meta = h(
    "div",
    { class: "hero-meta" },
    h(
      "div",
      { class: "meta-cell" },
      h("div", { class: "meta-label" }, remaining > 0 ? "To goal" : "Goal"),
      h("div", { class: "meta-value" }, remaining > 0 ? `${remaining} min` : "Met"),
    ),
    h(
      "div",
      { class: "meta-cell" },
      h("div", { class: "meta-label" }, "Streak"),
      h("div", { class: "meta-value accent" }, icon("flame", 15, 2), h("span", {}, String(streak.current))),
    ),
    h(
      "div",
      { class: "meta-cell" },
      h("div", { class: "meta-label" }, "Best"),
      h("div", { class: "meta-value" }, String(streak.longest)),
    ),
  );

  return h("section", { class: "card hero" }, wrap, meta);
}

function todayCard(ctx: Ctx): HTMLElement {
  const today = ctx.derived.today;
  const runs = ctx.derived.runs.filter((r) => r.date === today).sort((a, b) => b.createdAt - a.createdAt);
  const rain = ctx.store.hasRain(today);
  const scheduled = weekday(today) <= 5;
  const placeMap = ctx.store.placeMap();
  const siteMap = ctx.store.siteMap();
  const eyebrow = `Today · ${dayLabel(today)}`;

  if (runs.length > 0) {
    const run = runs[0];
    const place = placeMap.get(run.placeId);
    const site = run.siteId ? siteMap.get(run.siteId) : undefined;
    const totalMinutes = runs.reduce((sum, r) => sum + r.minutes, 0);
    return h(
      "section",
      { class: "card today" },
      h("div", { class: "eyebrow" }, eyebrow),
      h(
        "div",
        { class: "today-row" },
        h(
          "div",
          {},
          h("div", { class: "today-main" }, `${totalMinutes} min`),
          h(
            "div",
            { class: "today-sub" },
            [place ? `${place.city}, ${place.country}` : "No place", site ? site.name : null, run.km !== null ? `${run.km} km` : null].filter(Boolean).join(" · "),
          ),
          runs.some((r) => r.note) ? h("div", { class: "today-note" }, runs.find((r) => r.note)!.note) : null,
        ),
        h(
          "button",
          {
            class: "ghost-btn",
            onclick: () => ctx.actions.openRun(today),
          },
          "Edit",
        ),
      ),
    );
  }

  if (rain) {
    return h(
      "section",
      { class: "card today" },
      h("div", { class: "eyebrow" }, eyebrow),
      h(
        "div",
        { class: "today-row" },
        h(
          "div",
          {},
          h("div", { class: "today-main rain" }, icon("drop", 20, 2), " Rain check"),
          h("div", { class: "today-sub" }, "Streak safe. No run required today."),
        ),
        h(
          "button",
          {
            class: "ghost-btn",
            onclick: () => ctx.actions.toggleRainToday(),
          },
          "Undo",
        ),
      ),
    );
  }

  if (!scheduled) {
    return h(
      "section",
      { class: "card today" },
      h("div", { class: "eyebrow" }, eyebrow),
      h("div", { class: "today-main" }, "Free day"),
      h("div", { class: "today-sub" }, "Weekends don't count. Run if you feel like it."),
    );
  }

  const preview = ctx.store.quickBankPreview();
  return h(
    "section",
    { class: "card today" },
    h("div", { class: "eyebrow" }, eyebrow),
    h(
      "div",
      { class: "today-row" },
      h(
        "div",
        {},
        h("div", { class: "today-main" }, "Nothing yet"),
        h(
          "div",
          { class: "today-sub" },
          preview ? "One tap banks your last run." : "Tap below after your jog.",
        ),
      ),
      preview
        ? h(
            "button",
            {
              type: "button",
              class: "quick-bank",
              "aria-label": `Bank ${preview.minutes} minutes now`,
              onclick: () => ctx.actions.quickBankToday(),
            },
            icon("bolt", 15, 2.2),
            `Bank ${preview.minutes} min`,
          )
        : null,
    ),
    h(
      "div",
      { class: "today-foot" },
      h(
        "button",
        {
          type: "button",
          class: "ghost-btn small",
          onclick: () => ctx.actions.openToday(),
        },
        "Other time or distance",
      ),
      h(
        "button",
        {
          type: "button",
          class: "ghost-btn small",
          onclick: () => ctx.actions.toggleRainToday(),
        },
        icon("drop", 14, 2),
        " Rain check",
      ),
    ),
  );
}

function career(ctx: Ctx): HTMLElement {
  const { total, runs } = ctx.derived;
  const showEstimate = ctx.store.setting("show_estimate", "0") === "1";
  const pace = medianPace(ctx.derived.runs);
  const est = showEstimate && pace !== null ? estimateKm(total.minutes, pace) : null;
  return h(
    "section",
    { class: "card career" },
    h(
      "div",
      { class: "stat" },
      h("div", { class: "stat-label" }, "Total banked"),
      h("div", { class: "stat-value", id: "total-minutes" }, formatDuration(total.minutes)),
    ),
    h(
      "div",
      { class: "stat" },
      h("div", { class: "stat-label" }, "Runs"),
      h("div", { class: "stat-value", id: "total-runs" }, String(runs.length)),
    ),
    h(
      "div",
      { class: "stat" },
      h("div", { class: "stat-label" }, "Measured km"),
      h("div", { class: "stat-value" }, total.km > 0 ? total.km.toFixed(1) : "0.0"),
      est !== null ? h("div", { class: "stat-extra" }, `≈ ${est} est.`) : null,
    ),
  );
}

function recent(ctx: Ctx): HTMLElement {
  const runs = ctx.derived.runs.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.createdAt - a.createdAt));
  const placeMap = ctx.store.placeMap();
  const siteMap = ctx.store.siteMap();
  const section = h("section", { class: "recent" }, h("div", { class: "section-title" }, "Recent"));
  if (runs.length === 0) {
    section.appendChild(
      h(
        "div",
        { class: "card empty" },
        h("div", { class: "empty-title" }, "Nothing banked yet"),
        h("div", { class: "empty-sub" }, "Your first 30 minutes are one tap away."),
      ),
    );
    return section;
  }
  const list = h("div", { class: "card list" });
  for (const run of runs.slice(0, 5)) {
    const place = placeMap.get(run.placeId);
    const site = run.siteId ? siteMap.get(run.siteId) : undefined;
    list.appendChild(
      h(
        "button",
        {
          class: "list-row",
          onclick: () => ctx.actions.openRun(run.date),
        },
        h(
          "div",
          { class: "list-main" },
          h("div", { class: "list-title" }, relativeDayLabel(run.date, ctx.derived.today)),
          h("div", { class: "list-sub" }, place ? `${place.city}, ${place.country}${site ? ` · ${site.name}` : ""}` : "No place"),
          run.note ? h("div", { class: "list-note" }, run.note) : null,
        ),
        h(
          "div",
          { class: "list-side" },
          h("div", { class: "list-value" }, `${run.minutes} min`),
          run.km !== null ? h("div", { class: "list-sub" }, `${run.km} km`) : null,
        ),
      ),
    );
  }
  section.appendChild(list);
  return section;
}

export function renderSaveState(ctx: Ctx): HTMLElement {
  const s = ctx.ui.sync;
  let state = "saved";
  let text = s.lastAt ? `Saved · ${agoText(s.lastAt)}` : "Saved on this phone";
  if (s.phase === "unauthorized") {
    state = "warn";
    text = "Key rejected · open settings to enter it again";
  } else if (s.phase === "offline") {
    state = "local";
    text = "Saved on this phone · syncs when signal returns";
  } else if (s.phase === "error" || s.phase === "rejected") {
    state = "local";
    text = "Saved on this phone, not synced yet";
  } else if (s.pending > 0 || s.phase === "syncing") {
    state = "saving";
    text = s.pending > 0 ? `Saving ${s.pending} change${s.pending === 1 ? "" : "s"}…` : "Saving…";
  }
  const shape = state === "saved" ? "cloudOk" : state === "warn" ? "close" : "cloudUp";
  return h("div", { class: "savestate", dataset: { state }, role: "status" }, icon(shape, 15, 2.2), h("span", {}, text));
}

export function renderHome(ctx: Ctx): HTMLElement {
  return h("main", { class: "view" }, hero(ctx), todayCard(ctx), renderSaveState(ctx), career(ctx), recent(ctx));
}

export function afterHome(ctx: Ctx, root: HTMLElement): void {
  const anim = ctx.ui.anim;
  if (!anim) return;
  const heroNum = root.querySelector<HTMLElement>("#hero-num");
  if (heroNum) animateNumber(heroNum, anim.weekMinutesFrom, anim.weekMinutesTo, (n) => String(Math.round(n)), 780);
  const totalEl = root.querySelector<HTMLElement>("#total-minutes");
  if (totalEl) animateNumber(totalEl, anim.totalFrom, anim.totalTo, (n) => formatDuration(n), 780);

  if (anim.delta > 0 && !reducedMotion()) {
    const dock = document.querySelector<HTMLElement>(".dock");
    const target = root.querySelector<HTMLElement>(".ring-center");
    if (dock && target) {
      const from = dock.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      const chip = h("div", { class: "delta-fly" }, `+${anim.delta} min`);
      document.body.appendChild(chip);
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - (from.top + from.height * 0.5);
      const flight = chip.animate(
        [
          { transform: "translate(-50%, -50%) scale(1)", opacity: 1 },
          { transform: `translate(calc(-50% + ${dx * 0.45}px), calc(-50% + ${dy * 0.55}px)) scale(1.08)`, opacity: 1, offset: 0.55 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(.72)`, opacity: 0 },
        ],
        { duration: 900, easing: "cubic-bezier(.2,.7,.2,1)" },
      );
      chip.style.left = `${from.left + from.width / 2}px`;
      chip.style.top = `${from.top + from.height / 2}px`;
      flight.onfinish = () => chip.remove();
    }
  }
}
