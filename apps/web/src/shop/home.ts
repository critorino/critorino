import { f, t } from "../lib/page-language.ts";
import type { IconName } from "../lib/icons.ts";
import { checkup } from "./checkup.ts";
import type { Desk } from "./desk.ts";
import { button, h, reason } from "./ui.ts";

type Open = (view: string) => void;

function tile(open: Open, view: string, glyph: IconName, name: string, state: string): HTMLButtonElement {
  return h("button", { type: "button", class: "shop-tile glass", on: { click: () => open(view) } }, h("span", { class: "ladder-icon", icon: glyph }), h("strong", {}, name), h("span", {}, state));
}

function free(desk: Desk): string {
  if (desk.masters.length) return t("A new one for each payment");
  const count = Object.values(desk.stock).reduce((sum, { available }) => sum + available, 0);
  return count === 1 ? t("1 free address") : count ? f("{count} free addresses", { count }) : t("Add the first one");
}

/** What the shop has, what is missing before it can sell, and a way to each. */
export function homeView(desk: Desk, holder: HTMLElement, open: Open): void {
  const forSale = desk.products.filter((product) => !product.archived).length;
  const { serving } = desk.license.customers;
  const state = h("div", {}, h("p", { class: "hint" }, t("One moment...")));
  holder.replaceChildren(
    h("div", { class: "shop-tiles" },
      tile(open, "products", "store", t("Products"), forSale === 1 ? t("1 for sale") : forSale ? f("{count} for sale", { count: forSale }) : t("Create the first one")),
      tile(open, "customers", "people", t("Customers"), serving === 1 ? t("1 with time or credits") : serving ? f("{count} with time or credits", { count: serving }) : t("They appear when they pay")),
      tile(open, "payments", "payments", t("Payments"), t("What came in, and what is waiting")),
      tile(open, "money", "treasury", t("Addresses"), free(desk))),
    state);
  void checkup(desk, state, open).catch((error: unknown) => state.replaceChildren(h("p", { class: "notice notice-danger", role: "alert" }, reason(error)), button(t("Try again"), () => homeView(desk, holder, open), "", "refresh")));
}
