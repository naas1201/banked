import type { Ctx } from "../ctx.ts";
import { agoText, h, icon } from "../ui.ts";
import { addDays, dayLabel, relativeDayLabel, weekday } from "../../shared/dates.ts";
import { placeUsage } from "../../shared/stats.ts";
import { storageIsPersistent } from "../store.ts";
import { medianPace } from "../../shared/stats.ts";
import { LIMITS } from "../../shared/validate.ts";
import { renderBadgeSheet } from "./badges.ts";
import { renderPassportSheet } from "./passport.ts";
import { renderYearbookSheet } from "./yearbook.ts";

function patchDraftNumbers(root: HTMLElement, minutes: string): void {
  const save = root.querySelector<HTMLElement>("#save-run");
  const editing = save?.dataset.editing === "1";
  if (save) save.textContent = editing ? "Save changes" : `Bank ${minutes || "?"} min`;
  root.querySelectorAll<HTMLElement>(".chip").forEach((chip) => {
    chip.classList.toggle("active", chip.dataset.value === minutes);
  });
}

function runSheet(ctx: Ctx): HTMLElement {
  const draft = ctx.ui.draft!;
  const today = ctx.derived.today;
  const place = ctx.store.placeMap().get(draft.placeId);
  const site = draft.siteId ? ctx.store.siteMap().get(draft.siteId) : undefined;
  const editing = draft.runId !== null;
  const canGoNext = draft.date < today;
  const scheduled = weekday(draft.date) <= 5;
  const rainHere = ctx.store.hasRain(draft.date);

  const minutesInput = h("input", {
    id: "minutes",
    class: "minutes-input",
    type: "text",
    inputmode: "numeric",
    pattern: "[0-9]*",
    maxlength: "4",
    value: draft.minutes,
    "aria-label": "Minutes",
    autocomplete: "off",
    oninput: (e: Event) => {
      const el = e.target as HTMLInputElement;
      const cleaned = el.value.replace(/[^0-9]/g, "").slice(0, 4);
      if (cleaned !== el.value) el.value = cleaned;
      draft.minutes = cleaned;
      patchDraftNumbers(document.getElementById("overlay") ?? document.body, cleaned);
    },
  }) as HTMLInputElement;

  const stepper = h(
    "div",
    { class: "stepper" },
    h(
      "button",
      {
        class: "step-btn",
        type: "button",
        "aria-label": "Five minutes less",
        onclick: () => {
          const next = String(Math.max(5, (parseInt(draft.minutes, 10) || 30) - 5));
          draft.minutes = next;
          minutesInput.value = next;
          patchDraftNumbers(document.getElementById("overlay") ?? document.body, next);
        },
      },
      icon("minus", 22, 2.2),
    ),
    h("div", { class: "minutes-wrap" }, minutesInput, h("span", { class: "minutes-unit" }, "min")),
    h(
      "button",
      {
        class: "step-btn",
        type: "button",
        "aria-label": "Five minutes more",
        onclick: () => {
          const next = String(Math.min(300, (parseInt(draft.minutes, 10) || 30) + 5));
          draft.minutes = next;
          minutesInput.value = next;
          patchDraftNumbers(document.getElementById("overlay") ?? document.body, next);
        },
      },
      icon("plus", 22, 2.2),
    ),
  );

  const chips = h(
    "div",
    { class: "chips" },
    ctx.store.quickChips().map((value) =>
      h(
        "button",
        {
          type: "button",
          class: `chip${draft.minutes === String(value) ? " active" : ""}`,
          dataset: { value: String(value) },
          onclick: () => {
            draft.minutes = String(value);
            minutesInput.value = String(value);
            patchDraftNumbers(document.getElementById("overlay") ?? document.body, String(value));
          },
        },
        String(value),
      ),
    ),
  );

  const noteCount = h(
    "span",
    { class: `note-count${draft.note.length >= LIMITS.noteLen ? " is-full" : ""}` },
    `${draft.note.length}/${LIMITS.noteLen}`,
  );
  const noteInput = h("input", {
    id: "note",
    type: "text",
    class: "note-input",
    placeholder: "Add a note (optional)",
    maxlength: String(LIMITS.noteLen),
    value: draft.note,
    "aria-label": "Note",
    autocomplete: "off",
    enterkeyhint: "done",
    oninput: (e: Event) => {
      const el = e.target as HTMLInputElement;
      const cleaned = el.value.replace(/[\u0000-\u001f\u007f]/g, " ").slice(0, LIMITS.noteLen);
      if (cleaned !== el.value) el.value = cleaned;
      draft.note = cleaned;
      noteCount.textContent = `${cleaned.length}/${LIMITS.noteLen}`;
      noteCount.classList.toggle("is-full", cleaned.length >= LIMITS.noteLen);
    },
  }) as HTMLInputElement;
  const noteRow = h("div", { class: "note-row" }, icon("pencil", 16, 2), noteInput, noteCount);

  const kmRow = h(
    "button",
    {
      type: "button",
      class: "row-toggle",
      onclick: () => ctx.actions.draftSetKmOpen(!draft.kmOpen),
    },
    icon("route", 17, 2),
    h("span", { class: "row-toggle-label" }, "Distance"),
    h("span", { class: "row-toggle-hint" }, draft.kmOpen ? "" : draft.km ? `${draft.km} km` : "optional"),
    h("span", { class: `switch${draft.kmOpen ? " on" : ""}` }),
  );

  const kmField = draft.kmOpen
    ? h(
        "div",
        { class: "km-field" },
        h("input", {
          id: "km",
          type: "text",
          inputmode: "decimal",
          maxlength: "6",
          placeholder: "5.0",
          value: draft.km,
          "aria-label": "Kilometres",
          autocomplete: "off",
          oninput: (e: Event) => {
            const el = e.target as HTMLInputElement;
            let cleaned = el.value.replace(/,/g, ".").replace(/[^0-9.]/g, "");
            const parts = cleaned.split(".");
            if (parts.length > 2) cleaned = `${parts[0]}.${parts.slice(1).join("")}`;
            if (cleaned !== el.value) el.value = cleaned;
            draft.km = cleaned;
          },
        }) as HTMLInputElement,
        h("span", { class: "minutes-unit" }, "km"),
      )
    : null;

  const placeRow = h(
    "button",
    { type: "button", class: `row-place${place ? "" : " missing"}`, onclick: () => ctx.actions.openPlacePicker() },
    icon("pin", 17, 2),
    h("span", { class: "row-place-text" }, place ? `${place.city}, ${place.country}` : "Choose where you ran"),
    icon("right", 18, 2),
  );

  const siteRow = h(
    "button",
    { type: "button", class: `row-place${site ? "" : " missing"}`, onclick: () => ctx.actions.openSitePicker() },
    icon("passport", 17, 2),
    h(
      "span",
      { class: "row-place-text" },
      !place ? "Pick a city first" : site ? `Site · ${site.name}` : ctx.store.sitesForPlace(draft.placeId).length > 0 ? "No site · city-level stamp" : "Add a jogging site (optional)",
    ),
    icon("right", 18, 2),
  );

  const rainRow = scheduled && !editing && draft.date <= today
    ? h(
        "button",
        { type: "button", class: "row-toggle", onclick: () => ctx.actions.draftToggleRain() },
        icon("drop", 17, 2),
        h("span", { class: "row-toggle-label" }, "Rain check"),
        h("span", { class: "row-toggle-hint" }, rainHere ? "keeps the streak" : "excuse this day"),
        h("span", { class: `switch${rainHere ? " on" : ""}` }),
      )
    : null;

  const body = h(
    "div",
    { class: "sheet-body" },
    stepper,
    chips,
    h("div", { class: "sheet-rows" }, kmRow, kmField, placeRow, siteRow, noteRow, rainRow),
  );

  const save = h(
    "button",
    { type: "button", class: "primary", id: "save-run", dataset: { editing: editing ? "1" : "0" }, onclick: () => ctx.actions.draftSave() },
    editing ? "Save changes" : `Bank ${draft.minutes || "?"} min`,
  );

  return h(
    "div",
    { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": editing ? "Edit run" : "New run" },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Previous day", onclick: () => ctx.actions.draftSetDate(addDays(draft.date, -1)) }, icon("left", 20, 2)),
      h(
        "div",
        { class: "sheet-title" },
        h("div", { class: "sheet-title-main" }, relativeDayLabel(draft.date, today)),
        h("div", { class: "sheet-title-sub" }, dayLabel(draft.date)),
      ),
      h(
        "button",
        { type: "button", class: "icon-btn", "aria-label": "Next day", disabled: !canGoNext, onclick: () => ctx.actions.draftSetDate(addDays(draft.date, 1)) },
        icon("right", 20, 2),
      ),
    ),
    body,
    save,
    editing ? h("button", { type: "button", class: "danger-ghost", onclick: () => ctx.actions.draftDelete() }, "Delete run") : null,
  );
}

function placeSheet(ctx: Ctx): HTMLElement {
  const usage = placeUsage(ctx.derived.runs);
  const places = ctx.store.places().slice().sort((a, b) => (usage.get(b.id)?.runs ?? 0) - (usage.get(a.id)?.runs ?? 0));
  const list = h("div", { class: "place-list" });
  for (const place of places) {
    const selected = ctx.ui.draft?.placeId === place.id;
    list.appendChild(
      h(
        "button",
        {
          type: "button",
          class: `place-option${selected ? " selected" : ""}`,
          onclick: () => ctx.actions.draftSelectPlace(place.id),
        },
        h("div", {}, h("div", { class: "place-city" }, place.city), h("div", { class: "place-country" }, place.country)),
        h("div", { class: "place-side" }, h("span", { class: "place-count" }, `${usage.get(place.id)?.runs ?? 0} ${(usage.get(place.id)?.runs ?? 0) === 1 ? "run" : "runs"}`), selected ? icon("check", 18, 2.4) : null),
      ),
    );
  }
  if (places.length === 0) list.appendChild(h("div", { class: "empty-sub" }, "No places yet. Add the city you run in."));

  const countryInput = h("input", {
    type: "text",
    class: "field",
    placeholder: "Country",
    value: ctx.ui.placeNew.country,
    autocomplete: "country-name",
    autocapitalize: "words",
    oninput: (e: Event) => {
      ctx.ui.placeNew.country = (e.target as HTMLInputElement).value;
    },
  }) as HTMLInputElement;
  const cityInput = h("input", {
    type: "text",
    class: "field",
    placeholder: "City",
    value: ctx.ui.placeNew.city,
    autocomplete: "address-level2",
    autocapitalize: "words",
    oninput: (e: Event) => {
      ctx.ui.placeNew.city = (e.target as HTMLInputElement).value;
    },
  }) as HTMLInputElement;

  return h(
    "div",
    { class: "sheet sheet-top", role: "dialog", "aria-modal": "true", "aria-label": "Places" },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close places", onclick: () => ctx.actions.closePlacePicker() }, icon("close", 20, 2)),
      h("div", { class: "sheet-title" }, h("div", { class: "sheet-title-main" }, "Where did you run?")),
      h("span", { class: "sheet-spacer" }),
    ),
    list,
    h(
      "div",
      { class: "place-new" },
      h("div", { class: "eyebrow" }, "New place"),
      h("div", { class: "field-row" }, countryInput, cityInput),
      ctx.ui.placeNew.error ? h("div", { class: "field-error" }, ctx.ui.placeNew.error) : null,
      h("button", { type: "button", class: "primary ghost-tone", onclick: () => ctx.actions.placeNewSubmit() }, "Add place"),
    ),
  );
}

function siteSheet(ctx: Ctx): HTMLElement {
  const draft = ctx.ui.draft!;
  const place = ctx.store.placeMap().get(draft.placeId);
  const usage = new Map<string, number>();
  for (const run of ctx.derived.runs) {
    if (run.siteId) usage.set(run.siteId, (usage.get(run.siteId) ?? 0) + 1);
  }
  const sites = ctx.store.sitesForPlace(draft.placeId).slice().sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0));
  const list = h("div", { class: "place-list" });
  list.appendChild(
    h(
      "button",
      {
        type: "button",
        class: `place-option${draft.siteId === "" ? " selected" : ""}`,
        onclick: () => ctx.actions.draftSelectSite(""),
      },
      h("div", {}, h("div", { class: "place-city" }, "No site"), h("div", { class: "place-country" }, "City-level stamp only")),
      h("div", { class: "place-side" }, draft.siteId === "" ? icon("check", 18, 2.4) : null),
    ),
  );
  for (const site of sites) {
    const count = usage.get(site.id) ?? 0;
    const selected = draft.siteId === site.id;
    list.appendChild(
      h(
        "button",
        {
          type: "button",
          class: `place-option${selected ? " selected" : ""}`,
          onclick: () => ctx.actions.draftSelectSite(site.id),
        },
        h("div", {}, h("div", { class: "place-city" }, site.name), h("div", { class: "place-country" }, place ? place.city : "")),
        h(
          "div",
          { class: "place-side" },
          h("span", { class: "place-count" }, `${count} ${count === 1 ? "run" : "runs"}`),
          selected ? icon("check", 18, 2.4) : null,
        ),
      ),
    );
  }
  if (sites.length === 0) list.appendChild(h("div", { class: "empty-sub" }, "No sites yet for this city. Add the park or loop you run."));

  const nameInput = h("input", {
    type: "text",
    class: "field",
    placeholder: "e.g. Rizal Park",
    value: ctx.ui.siteNew.name,
    maxlength: "60",
    autocomplete: "off",
    "aria-label": "Site name",
    oninput: (e: Event) => {
      ctx.ui.siteNew.name = (e.target as HTMLInputElement).value;
    },
  }) as HTMLInputElement;

  return h(
    "div",
    { class: "sheet sheet-top", role: "dialog", "aria-modal": "true", "aria-label": "Jogging sites" },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close sites", onclick: () => ctx.actions.closeSitePicker() }, icon("close", 20, 2)),
      h("div", { class: "sheet-title" }, h("div", { class: "sheet-title-main" }, place ? `Where in ${place.city}?` : "Jogging site")),
      h("span", { class: "sheet-spacer" }),
    ),
    list,
    h(
      "div",
      { class: "place-new" },
      h("div", { class: "eyebrow" }, "New site"),
      h("div", { class: "field-row single" }, nameInput),
      ctx.ui.siteNew.error ? h("div", { class: "field-error" }, ctx.ui.siteNew.error) : null,
      h("button", { type: "button", class: "primary ghost-tone", onclick: () => ctx.actions.siteNewSubmit() }, "Add site"),
    ),
  );
}

function syncLine(ctx: Ctx): string {
  const s = ctx.ui.sync;
  if (s.phase === "syncing") return "Syncing…";
  if (s.phase === "offline") return "Offline. Changes stay on this phone.";
  if (s.phase === "unauthorized") return "Key rejected. Enter the new key.";
  if (s.phase === "rejected") return "Server refused a change. It stays on this phone.";
  if (s.phase === "error") return "Server unreachable. Will retry.";
  if (!s.lastAt) return "Not synced yet";
  return `Synced ${agoText(s.lastAt)}`;
}

function settingsSheet(ctx: Ctx): HTMLElement {
  const goal = ctx.store.goalMinutes();
  const pace = medianPace(ctx.derived.runs);
  const estimateOn = ctx.store.setting("show_estimate", "0") === "1";
  const usage = placeUsage(ctx.derived.runs);
  const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as unknown as { standalone?: boolean }).standalone === true;

  const goalRow = h(
    "div",
    { class: "set-row" },
    h("div", {}, h("div", { class: "set-label" }, "Weekly goal"), h("div", { class: "set-sub" }, "minutes, Monday to Friday")),
    h(
      "div",
      { class: "goal-stepper" },
      h("button", { type: "button", class: "icon-btn small", "aria-label": "Less", onclick: () => ctx.actions.setGoal(Math.max(60, goal - 15)) }, icon("minus", 18, 2.2)),
      h("span", { class: "goal-value" }, `${goal}`),
      h("button", { type: "button", class: "icon-btn small", "aria-label": "More", onclick: () => ctx.actions.setGoal(Math.min(600, goal + 15)) }, icon("plus", 18, 2.2)),
    ),
  );

  const estimateRow = h(
    "button",
    { type: "button", class: `set-row${pace === null ? " is-disabled" : ""}`, disabled: pace === null, onclick: () => ctx.actions.toggleEstimate() },
    h(
      "div",
      {},
      h("div", { class: "set-label" }, "Estimated km"),
      h("div", { class: "set-sub" }, pace === null ? "Needs 3 runs with a distance. Never invented." : `Median pace ${pace.toFixed(1)} min/km. Estimates are marked ≈.`),
    ),
    h("span", { class: `switch${estimateOn ? " on" : ""}` }),
  );

  const chipValues = ctx.store.quickChips();
  const chipCard = h(
    "div",
    { class: "set-card" },
    h("div", { class: "eyebrow" }, "Quick chips"),
    h(
      "div",
      { class: "set-row chip-set" },
      h(
        "div",
        {},
        h("div", { class: "set-label" }, "Run sheet presets"),
        h("div", { class: "set-sub" }, "Four presets, 1 to 1440 min. Values re-sort on edit."),
      ),
      h(
        "div",
        { class: "chip-inputs" },
        chipValues.map((value, index) =>
          h("input", {
            type: "text",
            class: "chip-input",
            inputmode: "numeric",
            maxlength: "4",
            value: String(value),
            "aria-label": `Chip ${index + 1} minutes`,
            autocomplete: "off",
            onchange: (e: Event) => ctx.actions.setQuickChip(index, (e.target as HTMLInputElement).value),
          }),
        ),
      ),
    ),
  );

  const importInput = h("input", {
    type: "file",
    accept: "application/json,.json",
    class: "file-input",
    "aria-hidden": "true",
    tabindex: "-1",
    onchange: (e: Event) => {
      const el = e.target as HTMLInputElement;
      const file = el.files?.[0];
      if (file) void ctx.actions.importFile(file);
      el.value = "";
    },
  }) as HTMLInputElement;

  const placesCard = h("div", { class: "set-card" }, h("div", { class: "eyebrow" }, "Places"));
  for (const place of ctx.store.places()) {
    const count = usage.get(place.id)?.runs ?? 0;
    placesCard.appendChild(
      h(
        "div",
        { class: "set-row" },
        h("div", {}, h("div", { class: "set-label" }, place.city), h("div", { class: "set-sub" }, `${place.country} · ${count} ${count === 1 ? "run" : "runs"}`)),
        count === 0 ? h("button", { type: "button", class: "icon-btn small", "aria-label": `Remove ${place.city}`, onclick: () => ctx.actions.placeRemove(place.id) }, icon("trash", 17, 1.9)) : null,
      ),
    );
  }
  if (ctx.store.places().length === 0) placesCard.appendChild(h("div", { class: "set-sub" }, "No places yet."));

  const syncCard = h(
    "div",
    { class: "set-card" },
    h("div", { class: "eyebrow" }, "Sync"),
    h(
      "div",
      { class: "set-row" },
      h(
        "div",
        {},
        h("div", { class: "set-label" }, syncLine(ctx)),
        h("div", { class: "set-sub" }, ctx.ui.sync.pending > 0 ? `${ctx.ui.sync.pending} change${ctx.ui.sync.pending === 1 ? "" : "s"} waiting` : "Everything is on the server"),
      ),
      h("button", { type: "button", class: "icon-btn small", "aria-label": "Sync now", onclick: () => ctx.actions.syncNow() }, icon("cloudUp", 18, 1.9)),
    ),
    ctx.ui.sync.phase === "unauthorized"
      ? h("button", { type: "button", class: "secondary", onclick: () => ctx.actions.reenterKey() }, "Enter new key (keeps local runs)")
      : null,
  );

  const keyCard = h(
    "div",
    { class: "set-card" },
    h("div", { class: "eyebrow" }, "This phone"),
    h(
      "div",
      { class: "set-row" },
      h(
        "div",
        {},
        h("div", { class: "set-label" }, "Key never expires"),
        h(
          "div",
          { class: "set-sub" },
          storageIsPersistent()
            ? "Kept on this phone, marked persistent. You stay signed in."
            : "Kept on this phone. Open it from the home-screen icon to keep it for good.",
        ),
      ),
      icon("cloudOk", 18, 2),
    ),
  );

  return h(
    "div",
    { class: "sheet", role: "dialog", "aria-modal": "true", "aria-label": "Settings" },
    h("div", { class: "grab" }),
    h(
      "div",
      { class: "sheet-head" },
      h("span", { class: "sheet-spacer" }),
      h("div", { class: "sheet-title" }, h("div", { class: "sheet-title-main" }, "Settings")),
      h("button", { type: "button", class: "icon-btn", "aria-label": "Close settings", onclick: () => ctx.actions.closeSheet() }, icon("close", 20, 2)),
    ),
    h("div", { class: "set-card" }, goalRow, estimateRow),
    chipCard,
    placesCard,
    syncCard,
    keyCard,
    standalone
      ? null
      : h("div", { class: "install-hint" }, h("b", {}, "Install"), " tap Share → Add to Home Screen."),
    h(
      "div",
      { class: "sheet-actions" },
      h("button", { type: "button", class: "secondary", onclick: () => ctx.actions.exportData() }, icon("download", 17, 2), "Export"),
      h("button", { type: "button", class: "secondary", onclick: () => importInput.click() }, icon("upload", 17, 2), "Import"),
    ),
    h(
      "div",
      { class: "sheet-actions single" },
      h(
        "button",
        { type: "button", class: "danger-ghost", onclick: () => ctx.actions.eraseLocal() },
        ctx.ui.eraseArmed ? "Tap again to erase this phone's copy" : "Erase local data",
      ),
    ),
    importInput,
  );
}

export function renderSheets(ctx: Ctx): HTMLElement | null {
  const sheets: HTMLElement[] = [];
  if (ctx.ui.settingsOpen) sheets.push(settingsSheet(ctx));
  else if (ctx.ui.draft) {
    sheets.push(runSheet(ctx));
    if (ctx.ui.siteOpen) sheets.push(siteSheet(ctx));
    else if (ctx.ui.placeOpen) sheets.push(placeSheet(ctx));
  } else if (ctx.ui.badge) {
    const badge = renderBadgeSheet(ctx);
    if (badge) sheets.push(badge);
  } else if (ctx.ui.passportOpen) {
    sheets.push(renderPassportSheet(ctx));
  } else if (ctx.ui.yearbookYear !== null) {
    const yearbook = renderYearbookSheet(ctx);
    if (yearbook) sheets.push(yearbook);
  }
  if (sheets.length === 0) return null;
  const overlay = h("div", { class: "overlay", id: "overlay" });
  sheets.forEach((sheet, index) => {
    const wrap = h("div", { class: `sheet-wrap${index > 0 ? " on-top" : ""}${ctx.ui.enter && index === 0 ? " enter" : ""}` });
    wrap.appendChild(h("button", { type: "button", class: "overlay-backdrop", "aria-label": "Close", onclick: () => ctx.actions.closeSheet() }));
    wrap.appendChild(sheet);
    overlay.appendChild(wrap);
  });
  return overlay;
}
