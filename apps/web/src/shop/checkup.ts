import { f, t } from "../lib/page-language.ts";
import type { Desk, Finding } from "./desk.ts";
import { button, h, panel, tag } from "./ui.ts";

type Advice = [text: string, view: string | null, action: string];

/** The same findings the API gives programs, in words for people and with the place where each is fixed. */
const ADVICE: Record<string, Advice> = {
  test_key: [t("This is a practice shop: no real money can arrive. When everything works, open one with real payments."), null, ""],
  no_name: [t("Customers do not see the name of your shop."), "look", t("Write it")],
  no_free_address: [t("On one of your networks every address is in use, so the next customer cannot pay there."), "money", t("Add addresses")],
  few_addresses: [t("You have few addresses, and each serves one customer at a time."), "money", t("Add addresses")],
  no_addresses: [t("You have not said where the money should arrive."), "money", t("Add my address")],
  product_without_address: [t("One of your products cannot be bought, because no address is set for its coins."), "money", t("Add addresses")],
  product_one_address: [t("One of your products uses a single address, so two customers cannot pay at the same time."), "money", t("Add addresses")],
  no_notices: [t("Nobody tells you when a payment arrives."), "notices", t("Turn on notices")],
  notices_failing: [t("One of your notification addresses is not answering."), "notices", t("Look at it")],
  near_limit: [t("Your shop used most of the payments it can take today. The count starts again at midnight UTC. Write to support if you need more."), null, ""],
};

export async function checkupView(desk: Desk, holder: HTMLElement, open: (view: string) => void): Promise<void> {
  const { ready, findings } = await desk.ask<{ ready: boolean; findings: Finding[] }>("check");
  const worst = [...findings.filter((entry) => entry.level === "problem"), ...findings.filter((entry) => entry.level === "advice")];
  const seen = new Set<string>();
  const lines = worst.filter((entry) => ADVICE[entry.code] && !seen.has(entry.code) && seen.add(entry.code));
  const problems = lines.filter((entry) => entry.level === "problem").length;
  const noProducts = !desk.products.some((product) => !product.archived);
  holder.replaceChildren(panel(ready && !noProducts ? t("You are ready to sell") : problems ? (problems === 1 ? t("One thing stops you from selling") : f("{count} things stop you from selling", { count: problems })) : t("Almost ready"),
    lines.length || noProducts ? h("ul", { class: "shop-rows" },
      noProducts ? h("li", {}, tag(t("To do"), "tag-warn"), h("span", {}, t("You have nothing for sale yet.")), button(t("Create a product"), () => open("products"), "button-small")) : null,
      ...lines.map((entry) => {
        const [text, view, action] = ADVICE[entry.code]!;
        return h("li", {}, tag(entry.level === "problem" ? t("Fix this") : t("Good to know"), entry.level === "problem" ? "tag-danger" : "tag-warn"), h("span", {}, text), view ? button(action, () => open(view), "button-small") : null);
      })) : h("p", {}, t("Addresses, products and notices are all in order.")),
    h("div", { class: "shop-actions" }, button(t("Check again"), () => void checkupView(desk, holder, open), "", "refresh"))));
}
