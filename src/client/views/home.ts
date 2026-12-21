import type { Ctx } from "../ctx.ts";
import { animateNumber, createRing, h, icon, reducedMotion } from "../ui.ts";
import { estimateKm, formatDuration, medianPace, placeUsage } from "../../shared/stats.ts";
import { dayLabel, relativeDayLabel, weekday } from "../../shared/dates.ts";
import { todayKey } from "../store.ts";

function dotRow(ctx: Ctx): HTMLElement {
  const row = h("div", { class: "dots", "aria-label": "weekdays this week" });
  const labels = ["Mon", "Tue", "Wed", "Thu", "Fri"];
  ctx.derived.week.dots.forEach((state, i) => {
    const dot = h("span", { class: `dot dot-${state}`, title: labels[i] });
    if (state === "rain") dot.appendChild(icon("drop", 10, 2.4));
    row.appendChild(dot);
  });
  return row;
}

function hero(ctx: Ctx): HTMLElement {
  const { week, streak } = ctx.derived;
  const goal = ctx.store.goalMinutes();
  const anim = ctx.ui.anim;
  const fromPercent = anim ? Math.min(100, Math.round((anim.weekMinutesFrom / goal) * 100)) : week.percent;
  const ring = createRing(236, 16, fromPercent);
  const num = h("div", { class: "hero-num", id: "hero-num" }, String(week.minutes));
  const center = h(
    "div",
    { class: "ring-center" },
    num,
    h("div", { class: "hero-unit" }, "min this week"),
    dotRow(ctx),
  );
  const wrap = h("div", { class: "ring-wrap" }, ring.el, center);
  if (anim) requestAnimationFrame(() => requestAnimationFrame(() => ring.setPercent(week.percent)));

  const meta = h(
    "div",
    { class: "hero-meta" },
    h(
      "div",
      { class: "meta-cell" },
      h("div", { class: "meta-label" }, "Goal"),
      h("div", { class: "meta-value" }, `${goal} min`),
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
  const eyebrow = `Today · ${dayLabel(today)}`;

  if (runs.length > 0) {
    const run = runs[0];
    const place = placeMap.get(run.placeId);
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
            [place ? `${place.city}, ${place.country}` : "No place", run.km !== null ? `${run.km} km` : null].filter(Boolean).join(" · "),
          ),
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
        h("div", { class: "today-sub" }, "Tap below after your jog."),
      ),
      h(
        "button",
        {
          class: "ghost-btn",
          onclick: () => ctx.actions.toggleRainToday(),
        },
        icon("drop", 15, 2),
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
  const usage = placeUsage(runs);
  for (const run of runs.slice(0, 5)) {
    const place = placeMap.get(run.placeId);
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
          h("div", { class: "list-sub" }, place ? `${place.city}, ${place.country}` : "No place"),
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
  void usage;
  section.appendChild(list);
  return section;
}

export function renderHome(ctx: Ctx): HTMLElement {
  return h("main", { class: "view" }, hero(ctx), todayCard(ctx), career(ctx), recent(ctx));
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
  void todayKey;
}
