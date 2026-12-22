import type { Ctx } from "../ctx.ts";
import { h, icon } from "../ui.ts";
import { monthSummary, monthlyMinutes } from "../../shared/stats.ts";
import { monthKey, monthLabel, monthWeekdayGrid, nextMonth, prevMonth, weekday } from "../../shared/dates.ts";

const WEEKDAY_HEADS = ["Mon", "Tue", "Wed", "Thu", "Fri"];
const MONTH_INITIALS = ["J", "F", "M", "A", "M", "J", "J", "A", "S", "O", "N", "D"];

function cell(ctx: Ctx, date: string | null): HTMLElement {
  if (!date) return h("div", { class: "cell cell-blank" });
  const info = ctx.derived.index.get(date);
  const minutes = info?.minutes ?? 0;
  const rain = !!info?.rain;
  const future = date > ctx.derived.today;
  const before = ctx.derived.start === null || date < ctx.derived.start;
  const isToday = date === ctx.derived.today;
  const classes = ["cell"];
  if (minutes > 0) classes.push("run");
  else if (rain) classes.push("rain");
  else if (before) classes.push("before");
  else if (!future) classes.push("missed");
  if (future) classes.push("future");
  if (isToday) classes.push("is-today");

  const label = `${date}: ${minutes > 0 ? `${minutes} minutes` : rain ? "rain check" : future ? "upcoming" : before ? "before you started" : "no run"}`;
  const btn = h(
    "button",
    {
      class: classes.join(" "),
      disabled: future,
      "aria-label": label,
      onclick: () => ctx.actions.openRun(date),
    },
    h("span", { class: "cell-num" }, String(parseInt(date.slice(8, 10), 10))),
  );
  if (minutes > 0) btn.appendChild(h("span", { class: "cell-min" }, String(minutes)));
  else if (rain) btn.appendChild(h("span", { class: "cell-drop" }, icon("drop", 13, 2.2)));
  if (minutes > 0) btn.style.setProperty("--p", String(Math.min(1, minutes / 60)));
  return btn;
}

export function renderCalendar(ctx: Ctx): HTMLElement {
  const key = ctx.ui.month;
  const today = ctx.derived.today;
  const currentMonth = today.slice(0, 7);
  const rows = monthWeekdayGrid(key);
  const atCurrent = key >= currentMonth;

  const grid = h("div", { class: "cal-grid" });
  for (const head of WEEKDAY_HEADS) grid.appendChild(h("div", { class: "cal-head-cell" }, head));
  for (const row of rows) for (const date of row) grid.appendChild(cell(ctx, date));

  const summary = monthSummary(ctx.derived.runs, key);
  const perfectInMonth = ctx.derived.perfectWeekStarts.filter((d) => monthKey(d) === key).length;
  const weekendRuns = ctx.derived.runs.filter((r) => monthKey(r.date) === key && weekday(r.date) > 5);

  const year = parseInt(key.slice(0, 4), 10);
  const series = monthlyMinutes(ctx.derived.runs, year);
  const max = Math.max(1, ...series);
  const chart = h("div", { class: "year-chart" });
  series.forEach((minutes, i) => {
    const bar = h("div", { class: `bar-wrap${i + 1 === parseInt(key.slice(5, 7), 10) ? " is-current" : ""}` });
    bar.appendChild(
      h(
        "div",
        { class: "bar-track" },
        h("div", { class: "bar", style: { height: `${Math.round((minutes / max) * 100)}%` }, title: `${minutes} min` }),
      ),
    );
    bar.appendChild(h("div", { class: "bar-label" }, MONTH_INITIALS[i]));
    chart.appendChild(bar);
  });

  return h(
    "main",
    { class: "view" },
    h(
      "div",
      { class: "cal-nav" },
      h("button", { class: "icon-btn", "aria-label": "Previous month", onclick: () => ctx.actions.setMonth(prevMonth(key)) }, icon("left", 20, 2)),
      h("div", { class: "cal-title" }, monthLabel(key)),
      h(
        "button",
        { class: "icon-btn", "aria-label": "Next month", disabled: atCurrent, onclick: () => ctx.actions.setMonth(nextMonth(key)) },
        icon("right", 20, 2),
      ),
    ),
    h("section", { class: `card cal-card${ctx.ui.monthDir ? ` cal-in-${ctx.ui.monthDir}` : ""}` }, grid),
    h(
      "div",
      { class: "cal-legend" },
      h("span", { class: "legend-item" }, h("i", { class: "legend-swatch swatch-run" }), "run"),
      h("span", { class: "legend-item" }, icon("drop", 13, 2.2), "rain check"),
      h("span", { class: "legend-item" }, h("i", { class: "legend-swatch swatch-missed" }), "missed"),
    ),
    weekendRuns.length > 0
      ? h(
          "div",
          { class: "weekend-note" },
          "Weekend extras: ",
          weekendRuns
            .slice()
            .sort((a, b) => (a.date < b.date ? -1 : 1))
            .map((r) => `${parseInt(r.date.slice(8, 10), 10)} ${r.minutes}m`)
            .join(" · "),
        )
      : null,
    h(
      "section",
      { class: "card month-stats" },
      h("div", { class: "stat" }, h("div", { class: "stat-label" }, "Runs"), h("div", { class: "stat-value" }, String(summary.runs))),
      h("div", { class: "stat" }, h("div", { class: "stat-label" }, "Minutes"), h("div", { class: "stat-value" }, String(summary.minutes))),
      h("div", { class: "stat" }, h("div", { class: "stat-label" }, "Perfect weeks"), h("div", { class: "stat-value" }, String(perfectInMonth))),
    ),
    h(
      "section",
      { class: "card year-card" },
      h(
        "div",
        { class: "year-head" },
        h("div", { class: "section-title tight" }, `${year} by month`),
        h("div", { class: "year-total" }, `${series.reduce((a, b) => a + b, 0)} min`),
      ),
      chart,
    ),
  );
}
