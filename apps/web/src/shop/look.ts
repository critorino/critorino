import { inkOn } from "@critorino/core/brand";

import { toast } from "../lib/dom.ts";
import { t } from "../lib/page-language.ts";
import type { Account, Desk } from "./desk.ts";
import { button, field, form, h, panel, problem, Say, work } from "./ui.ts";

const SIDE = 256;
const MOST = 30_000;

/** Makes any picture small enough to travel with the page: first smaller in detail, then in size. */
async function shrink(file: File): Promise<string> {
  const picture = await createImageBitmap(file).catch(() => { throw new Say(t("That file is not a picture this browser can open. Try a PNG or a JPEG.")); });
  for (const side of [SIDE, 192, 128, 96]) {
    const scale = Math.min(1, side / Math.max(picture.width, picture.height));
    const canvas = h("canvas");
    canvas.width = Math.max(1, Math.round(picture.width * scale));
    canvas.height = Math.max(1, Math.round(picture.height * scale));
    canvas.getContext("2d")!.drawImage(picture, 0, 0, canvas.width, canvas.height);
    for (const [type, quality] of [["image/png", 1], ["image/webp", 0.9], ["image/webp", 0.7]] as const) {
      const url = canvas.toDataURL(type, quality);
      if (url.startsWith(`data:${type}`) && (url.length - url.indexOf(",")) * 0.75 <= MOST) return url;
    }
  }
  throw new Say(t("That picture has too much detail to be a logo. Try a simpler one."));
}

/** The shop's own look on the payment page, with a small preview that changes while it is edited. */
export function lookView(desk: Desk, holder: HTMLElement): void {
  const { brand, label } = desk.account;
  const name = h("input", { maxLength: 40, value: brand?.name ?? label ?? "", autocomplete: "off" });
  const color = h("input", { type: "color", value: brand?.color ?? "#cbfa47" });
  const file = h("input", { type: "file", accept: "image/png,image/jpeg,image/webp" });
  let logo: string | null | undefined;

  const mark = h("img", { alt: "", hidden: true });
  const shown = h("strong");
  const pay = h("span", { class: "shop-preview-pay" }, t("Pay $12.00"));
  const preview = (): void => {
    shown.textContent = name.value.trim() || t("Your shop");
    pay.style.background = color.value;
    pay.style.color = inkOn(color.value);
    if (logo) mark.src = logo;
    mark.hidden = !logo;
  };
  name.addEventListener("input", preview);
  color.addEventListener("input", preview);
  const fileNote = problem();
  file.addEventListener("change", async () => {
    fileNote.textContent = "";
    const chosen = file.files?.[0];
    if (!chosen) return;
    try {
      logo = await shrink(chosen);
      preview();
    } catch (error) {
      file.value = "";
      fileNote.textContent = error instanceof Say ? error.message : t("Something went wrong. Try again.");
    }
  });
  preview();

  const note = problem();
  const back = button(t("Use the usual look"), () => void work(back, note, async () => {
    await desk.ask("merchant", { method: "PATCH", body: { brand: null } });
    await desk.load();
    lookView(desk, holder);
  }), "button-quiet");

  holder.replaceChildren(h("div", { class: "shop-two" },
    panel(t("Your name, logo and color on the payment page"), brand?.halted ? h("p", { class: "notice notice-warn" }, t("Support switched off the pages of this shop. Write to them to have them back.")) : null,
      form(t("Save the look"), async () => {
        if (!name.value.trim()) throw new Say(t("Write the name of your shop."));
        const next = await desk.ask<Pick<Account, "brand">>("merchant", { method: "PATCH", body: { label: name.value.trim(), brand: { name: name.value.trim(), color: color.value, ...(logo === undefined ? {} : { logo }) } } });
        desk.account.brand = next.brand;
        desk.account.label = name.value.trim();
        toast(t("Saved. New payments carry it."));
        lookView(desk, holder);
      }, field(t("Name"), name), field(t("Color of the buttons"), color), field(t("Logo (optional)"), file, brand?.hasLogo ? t("You already have one. Choose a file to change it.") : t("A PNG or JPEG. We make it smaller here, on your device.")), fileNote),
      brand && !brand.halted ? h("div", { class: "shop-actions" }, back) : null, note),
    h("aside", { class: "shop-preview glass ticket" }, h("p", { class: "label" }, t("How it looks")), h("div", { class: "shop-brand" }, mark, shown), h("p", { class: "shop-preview-amount figure" }, "$12.00"), pay, h("p", { class: "hint" }, t("Under it, a small line says that Critorino handles the payment.")))));
}
