import type { Ctx } from "../ctx.ts";
import { h, icon } from "../ui.ts";

const TABS: { tab: "home" | "calendar" | "badges"; icon: string; label: string }[] = [
  { tab: "home", icon: "pulse", label: "Bank" },
  { tab: "calendar", icon: "calendar", label: "Log" },
  { tab: "badges", icon: "star", label: "Badges" },
];

export function renderTabbar(ctx: Ctx): HTMLElement {
  return h(
    "nav",
    { class: "tabbar", "aria-label": "Main" },
    TABS.map((item) =>
      h(
        "button",
        {
          type: "button",
          class: `tab${ctx.ui.tab === item.tab ? " active" : ""}`,
          "aria-current": ctx.ui.tab === item.tab ? "page" : "false",
          onclick: () => ctx.actions.setTab(item.tab),
        },
        icon(item.icon, 24, 2),
        h("span", { class: "tab-label" }, item.label),
      ),
    ),
  );
}
