import { download, toast } from "../lib/dom.ts";
import { f, t } from "../lib/page-language.ts";
import type { Desk } from "./desk.ts";
import { forgetShop, savedShop, saveShop } from "./saved.ts";
import { button, confirmed, copyRow, field, form, h, panel, problem, Say, work } from "./ui.ts";

const PASSWORD_MIN = 10;

/** Offers the ways to keep a key. There is no other way back into a shop, because nobody has an account here. */
export function keepPanel(desk: Desk, title: string, text: string): HTMLElement {
  const name = desk.account?.label ?? t("My shop");
  const password = h("input", { type: "password", autocomplete: "new-password" });
  const again = h("input", { type: "password", autocomplete: "new-password" });
  return panel(title, h("p", {}, text), copyRow(desk.key),
    h("div", { class: "shop-actions" }, button(t("Download it"), () => download(`${f("Shop key for {name}", { name })}\n\n${desk.key}\n\n${t("Whoever has this key controls the shop. Keep it private.")}\n`, "critorino-shop-key.txt", "text/plain"), "button-small", "download")),
    h("details", { class: "shop-more" }, h("summary", {}, t("Remember it on this device")), h("p", { class: "hint" }, t("It is stored here encrypted with a password you choose. We cannot recover that password.")),
      form(t("Remember it"), async () => {
        if (password.value.length < PASSWORD_MIN) throw new Say(f("Use at least {count} characters.", { count: PASSWORD_MIN }));
        if (password.value !== again.value) throw new Say(t("The two passwords are not the same."));
        await saveShop(desk.key, name, desk.live, password.value);
        password.value = "";
        again.value = "";
        toast(t("Saved on this device."));
      }, h("div", { class: "shop-pair" }, field(t("Password"), password), field(t("The same again"), again)))));
}

export function keyView(desk: Desk, holder: HTMLElement, change: (key: string | null) => void): void {
  const note = problem();
  const rotate = button(t("Replace the key"), () => void (async () => {
    if (!(await confirmed(t("Replace the key of this shop?"), t("The key you use now stops working at once, also in your apps and servers."), t("Replace it")))) return;
    await work(rotate, note, async () => {
      const { apiKey } = await desk.ask<{ apiKey: string }>("merchant/rotate-key", { method: "POST", body: {} });
      forgetShop();
      change(apiKey);
    });
  })());
  const remove = button(t("Delete the shop"), () => void (async () => {
    if (!(await confirmed(t("Delete this shop and everything in it?"), t("Products, customers, payments and addresses are erased for good. Customers lose what they bought. This cannot be undone."), t("Delete everything")))) return;
    await work(remove, note, async () => {
      await desk.ask("merchant", { method: "DELETE" });
      forgetShop();
      change(null);
      toast(t("The shop is gone."));
    });
  })(), "button-danger");
  const saved = savedShop();
  holder.replaceChildren(
    keepPanel(desk, t("The key of your shop"), t("It opens this shop from any device. Your server uses the same one. Never put it in a page or an app that others can open.")),
    ...(saved ? [panel(t("On this device"), h("p", {}, t("This shop is remembered here behind your password.")), h("div", { class: "shop-actions" }, button(t("Forget it here"), () => { forgetShop(); keyView(desk, holder, change); })))] : []),
    panel(t("If somebody else may have the key"), h("p", {}, t("Replace it. Products, customers and links you already sent keep working.")), h("div", { class: "shop-actions" }, rotate, remove), note),
  );
}
