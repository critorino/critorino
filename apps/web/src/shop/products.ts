import { plainAmount } from "@critorino/core/amounts";
import { formatMoney } from "@critorino/core/summary";

import { productPrompt } from "../lib/ai-prompt.ts";
import { copyText, toast } from "../lib/dom.ts";
import { f, moneyLocale, pageLocale, t } from "../lib/page-language.ts";
import { HOSTED_API } from "../lib/site.ts";
import { railKey, type Desk, type Kind, type Product, type Rail } from "./desk.ts";
import { button, choice, copyRow, field, form, h, panel, problem, Say, tag, work } from "./ui.ts";

const number = (value: number): string => new Intl.NumberFormat(pageLocale).format(value);

export function priceLine(product: Pick<Product, "kind" | "price" | "months" | "credits">): string {
  const price = formatMoney(product.price, "USD", moneyLocale);
  if (product.kind === "credits") return f("{price} for {count} credits", { price, count: number(product.credits ?? 0) });
  if (product.kind === "subscription") return product.months === 1 ? f("{price} a month", { price }) : f("{price} every {count} months", { price, count: product.months ?? 0 });
  return f("{price}, once", { price });
}

function railPicker(desk: Desk, chosen: readonly Rail[] | null): { root: HTMLElement; value: () => Rail[] } {
  const kept = new Map((chosen ?? []).map((rail) => [railKey(rail), rail]));
  const offered = [...desk.rails(), ...(chosen ?? []).filter((rail) => rail.address && !desk.rails().some((known) => railKey(known) === railKey(rail)))];
  const boxes = offered.map((rail) => {
    const input = h("input", { type: "checkbox", checked: chosen ? kept.has(railKey(rail)) : rail.coin === "USDC" || rail.coin === "USDT" });
    return { rail: kept.get(railKey(rail)) ?? rail, input, root: h("label", { class: "topic-pill" }, input, h("span", {}, f("{coin} on {network}", { coin: rail.coin, network: desk.label(rail.network) }))) };
  });
  return {
    root: h("fieldset", { class: "choice-group" }, h("legend", { class: "label" }, t("Customers can pay with")), h("div", { class: "topic-pills" }, ...boxes.map((box) => box.root)),
      h("p", { class: "hint" }, t("Coins on networks where you added an address. They can also pay with other coins, converted for you."))),
    value: () => boxes.filter((box) => box.input.checked).map((box) => box.rail),
  };
}

function productForm(desk: Desk, product: Product | null, done: () => void): HTMLElement {
  const name = h("input", { maxLength: 80, value: product?.name ?? "", placeholder: t("Monthly plan, ebook, 100 images..."), autocomplete: "off" });
  const price = h("input", { inputMode: "decimal", value: product?.price ?? "", placeholder: "9.00", autocomplete: "off" });
  const months = h("select", {}, ...[1, 3, 6, 12].map((count) => h("option", { value: String(count) }, count === 1 ? t("1 month") : f("{count} months", { count }))));
  months.value = String(product?.months ?? 1);
  const credits = h("input", { inputMode: "numeric", value: product?.credits ? String(product.credits) : "", placeholder: "100", autocomplete: "off" });
  const about = h("textarea", { rows: 3, maxLength: 1000, value: product?.description ?? "" });
  const image = h("input", { type: "url", value: product?.image ?? "", placeholder: "https://", autocomplete: "off" });
  const delivers = h("textarea", { rows: 3, maxLength: 2000, value: product?.delivers ?? "" });
  const monthsField = field(t("Each payment lasts"), months, t("Customers pay again to renew. Nothing is charged by itself."));
  const creditsField = field(t("Credits in each pack"), credits, t("Your app uses them up one by one."));
  const show = (kind: Kind): void => {
    monthsField.hidden = kind !== "subscription";
    creditsField.hidden = kind !== "credits";
  };
  const kind = choice<Kind>(t("How it is paid"), [["once", t("One payment")], ["subscription", t("Subscription")], ["credits", t("Credits")]], product?.kind ?? "once", show);
  if (product) kind.root.disabled = true;
  show(product?.kind ?? "once");
  const rails = railPicker(desk, product?.accept ?? null);

  const cardFee = desk.card.serviceFeePercent;
  const cards = desk.card.available ? choice<"off" | "seller" | "customer">(t("Debit and credit cards"), [["off", t("No")], ["seller", t("Yes, I pay the fee")], ["customer", t("Yes, the customer pays it")]], product?.card ?? "off") : null;
  const cardNote = cards && h("p", { class: "hint" }, f("You receive USDC on Polygon. The service fee is {fee}%, and the card provider may add its own and ask your customer for an ID. You are never asked for one.", { fee: cardFee ?? "5-10" }));

  const fields = form(product ? t("Save the changes") : t("Create the product"), async () => {
    const value = plainAmount(price.value);
    if (!name.value.trim()) throw new Say(t("Write what you sell."));
    if (!/^\d{1,7}(\.\d{1,2})?$/.test(value) || !/[1-9]/.test(value)) throw new Say(t("Write the price in dollars, as in 9.00."));
    if (kind.value() === "credits" && !/^[1-9]\d{0,5}$/.test(credits.value.trim())) throw new Say(t("Write how many credits a pack has, as in 100."));
    if (image.value.trim() && !/^https:\/\/\S+$/.test(image.value.trim())) throw new Say(t("The picture needs a full address that starts with https://."));
    const accept = rails.value();
    if (!accept.length) throw new Say(t("Pick at least one coin."));
    const card = cards?.value() ?? product?.card ?? "off";
    if (card !== "off" && !accept.some((rail) => railKey(rail) === "POLYGON:USDC")) throw new Say(t("Card payments arrive as USDC on Polygon. Add an address on Polygon under Money, then pick USDC on Polygon."));
    const body = {
      name: name.value.trim(), price: value, description: about.value.trim() || null, image: image.value.trim() || null, delivers: delivers.value.trim() || null, accept, card,
      ...(product ? {} : { kind: kind.value() }), ...(kind.value() === "subscription" ? { months: Number(months.value) } : {}), ...(kind.value() === "credits" ? { credits: Number(credits.value) } : {}),
    };
    await desk.ask<Product>(product ? `products/${product.id}` : "products", { method: product ? "PATCH" : "POST", body });
    await desk.load();
    toast(product ? t("Saved.") : t("Your product is ready to share."));
    done();
  },
  field(t("What do you sell?"), name),
  kind.root,
  h("div", { class: "shop-pair" }, field(t("Price in dollars"), price), monthsField, creditsField),
  field(t("Describe it (optional)"), about),
  field(t("Picture (optional)"), image, t("The address of a picture that is already online.")),
  field(t("What they get after paying (optional)"), delivers, t("A download link, a code or an invitation. Only people who paid see it.")),
  rails.root,
  cards?.root,
  cardNote);
  if (desk.products.length) fields.beside(button(t("Cancel"), done, "button-quiet"));
  return panel(product ? t("Change the product") : t("New product"), fields);
}

function productCard(desk: Desk, product: Product, edit: () => void, redraw: () => void): HTMLElement {
  const note = problem();
  const prompt = productPrompt(product, { api: HOSTED_API, site: window.location.origin, test: !desk.live }, pageLocale?.startsWith("es") ?? false);
  const toggle = button(product.archived ? t("Sell it again") : t("Stop selling"), () => void work(toggle, note, async () => {
    await desk.ask(`products/${product.id}`, { method: "PATCH", body: { archived: !product.archived } });
    await desk.load();
    redraw();
  }), "button-quiet button-small");
  return h("article", { class: "shop-product glass ticket" },
    h("header", {}, h("div", {}, h("h4", {}, product.name), h("p", { class: "shop-price" }, priceLine(product))), product.archived ? tag(t("Not for sale")) : tag(t("For sale"), "tag-paid")),
    product.archived ? null : h("div", { class: "shop-share" },
      h("p", { class: "label" }, t("Its page, ready to share")),
      copyRow(product.page),
      h("details", { class: "shop-prompt" }, h("summary", {}, t("Put it in an app built with AI")),
        h("p", { class: "hint" }, t("Paste this into Lovable, Cursor, Claude or the assistant you use.")),
        h("pre", { class: "shop-code" }, prompt),
        button(t("Copy the text"), () => void copyText(prompt).then((copied) => toast(copied ? t("Copied.") : t("Select the text and copy it."))), "button-small", "copy"))),
    h("div", { class: "shop-actions" },
      !product.archived ? h("a", { class: "button button-small", href: product.page, target: "_blank", rel: "noopener" }, t("See it")) : null,
      button(t("Change"), edit, "button-small"), toggle), note);
}

export function productsView(desk: Desk, holder: HTMLElement, open: (view: string) => void): void {
  const draw = (): void => productsView(desk, holder, open);
  const edit = (product: Product | null): void => holder.replaceChildren(productForm(desk, product, draw));
  if (!desk.rails().length) {
    holder.replaceChildren(panel(t("First, where should the money arrive?"), h("p", {}, t("Add at least one address of your own wallet. Customers pay straight to it.")), h("div", { class: "shop-actions" }, button(t("Add my address"), () => open("money"), "button-accent button-go"))));
    return;
  }
  if (!desk.products.length) return edit(null);
  holder.replaceChildren(
    h("div", { class: "shop-head" }, h("p", { class: "hint" }, t("Share the page of a product anywhere, or put it in your app.")), button(t("New product"), () => edit(null), "button-accent", "plus")),
    h("div", { class: "shop-list" }, ...desk.products.map((product) => productCard(desk, product, () => edit(product), draw))),
  );
}
