import type { Ctx } from "../ctx.ts";
import { buildPassport, type PassportStamp } from "../../shared/passport.ts";
import { h, icon } from "../ui.ts";

const MONTH_SHORT = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const INKS = ["ink-a", "ink-b", "ink-c"];

function stampHash(key: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < key.length; i++) {
    hash ^= key.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash;
}

/** Deterministic tilt in degrees: +-4..8, never upright. */
export function stampRotation(key: string): number {
  const hash = stampHash(key);
  const magnitude = 4 + ((hash >>> 1) % 5);
  return (hash & 1) === 0 ? -magnitude : magnitude;
}

export function stampInk(key: string): string {
  return INKS[stampHash(key) % INKS.length];
}

function stampDate(date: string): string {
  return `${MONTH_SHORT[parseInt(date.slice(5, 7), 10) - 1]} ’${date.slice(2, 4)}`;
}

function stampEl(stamp: PassportStamp): HTMLElement {
  const where = stamp.siteName ? `${stamp.siteName}, ${stamp.city}, ${stamp.country}` : `${stamp.city}, ${stamp.country}`;
  const el = h(
    "div",
    {
      class: `passport-stamp ${stampInk(stamp.key)}`,
      title: `${where}: ${stamp.runs} runs`,
      "aria-label": `${where}: ${stamp.runs} runs since ${stamp.firstDate}`,
    },
    h("span", { class: "stamp-country" }, stamp.country.slice(0, 14).toUpperCase()),
    h("span", { class: "stamp-city" }, stamp.city),
    stamp.siteName ? h("span", { class: "stamp-site" }, stamp.siteName) : null,
    h("span", { class: "stamp-date" }, stampDate(stamp.firstDate)),
    h("span", { class: "stamp-runs" }, `${stamp.runs} run${stamp.runs === 1 ? "" : "s"}`),
  );
  el.style.setProperty("--rot", `${stampRotation(stamp.key)}deg`);
  return el;
}

export function renderPassportSheet(ctx: Ctx): HTMLElement {
  const pages = buildPassport(ctx.derived.runs, ctx.derived.places, ctx.derived.sites);
  const countries = pages.length;
  const cities = pages.reduce((n, p) => n + p.cities, 0);
  const runs = pages.reduce((n, p) => n + p.runs, 0);
  const body: HTMLElement[] = [];
  if (pages.length === 0) {
    body.push(
      h(
        "div",
        { class: "card empty passport-empty" },
        h("div", { class: "empty-title" }, "No stamps yet"),
        h("div", { class: "empty-sub" }, "Log a run in a city and it lands here."),
      ),
    );
  } else {
    const book = h("div", { class: "passport-pages" });
    pages.forEach((page, i) => {
      book.appendChild(
        h(
          "article",
          { class: "passport-page" },
          h(
            "header",
            { class: "passport-page-head" },
            h("span", { class: "passport-page-num" }, `${String(i + 1).padStart(2, "0")} / ${String(pages.length).padStart(2, "0")}`),
            h("span", { class: "passport-page-country" }, page.country),
            h(
              "span",
              { class: "passport-page-meta" },
              `${page.cities} ${page.cities === 1 ? "city" : "cities"} · ${page.runs} run${page.runs === 1 ? "" : "s"}`,
            ),
          ),
          h("div", { class: "passport-stamps" }, page.stamps.map(stampEl)),
          h("div", { class: "passport-page-foot" }, `Since ${stampDate(page.firstDate)} · ${page.minutes} min`),
        ),
      );
    });
    body.push(book);
  }
  return h(
    "div",
    { class: "sheet passport-sheet", role: "dialog", "aria-modal": "true", "aria-label": "Passport" },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("span", { class: "sheet-spacer" }),
      h("div", { class: "sheet-title" }, h("div", { class: "sheet-title-main" }, "Passport")),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close passport", onclick: () => ctx.actions.closeSheet() }, icon("close", 20, 2)),
    ),
    h(
      "div",
      { class: "passport-summary" },
      icon("passport", 16, 2),
      `${countries} ${countries === 1 ? "country" : "countries"} · ${cities} ${cities === 1 ? "city" : "cities"} · ${runs} run${runs === 1 ? "" : "s"}`,
    ),
    ...body,
    h("div", { class: "passport-hint" }, "One stamp per city, or per jogging site once you name one. Swipe the pages."),
  );
}
