import type { Ctx } from "../ctx.ts";
import { h, icon } from "../ui.ts";

export function renderAuth(ctx: Ctx): HTMLElement {
  const input = h("input", {
    type: "password",
    class: "field key-field",
    placeholder: "Paste your key",
    autocomplete: "off",
    autocapitalize: "off",
    spellcheck: "false",
    "aria-label": "Access key",
  }) as HTMLInputElement;
  return h(
    "div",
    { class: "auth screen" },
    h("div", { class: "auth-mark" }, icon("pulse", 34, 2.2)),
    h("h1", { class: "auth-title" }, "Banked"),
    h("p", { class: "auth-sub" }, "Your minutes, kept safe. One key, entered once on this phone."),
    h(
      "form",
      {
        class: "auth-form",
        onsubmit: (e: Event) => {
          e.preventDefault();
          const value = input.value.trim();
          if (!value) return;
          void ctx.actions.unlock(value);
        },
      },
      input,
      ctx.ui.authError ? h("div", { class: "field-error" }, ctx.ui.authError) : null,
      h("button", { type: "submit", class: "primary", disabled: ctx.ui.authBusy }, ctx.ui.authBusy ? "Checking…" : "Unlock"),
    ),
  );
}
