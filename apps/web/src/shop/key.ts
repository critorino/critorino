import { download, toast } from "../lib/dom.ts";
import { f, t } from "../lib/page-language.ts";
import type { Desk } from "./desk.ts";
import { forgetShop, savedShop, saveShop } from "./saved.ts";
import { button, confirmed, copyRow, h, panel, problem, work } from "./ui.ts";

const nameOf = (desk: Desk): string => desk.account?.label ?? t("My shop");

const downloadButton = (desk: Desk): HTMLButtonElement => button(t("Download it"), () => download(`${f("Password of the shop {name}", { name: nameOf(desk) })}\n\n${desk.key}\n\n${t("Whoever has it controls the shop. Keep it private.")}\n`, "critorino-shop-password.txt", "text/plain"), "button-small", "download");

interface PasswordStore { new (data: { id: string; name: string; password: string }): Credential }
/** Chrome, Edge and Android can keep the password like any other. Elsewhere there is no way to ask. */
function keepButton(desk: Desk): HTMLButtonElement | null {
  const Password = (window as { PasswordCredential?: PasswordStore }).PasswordCredential;
  return Password ? button(t("Save it in my browser"), () => void navigator.credentials.store(new Password({ id: nameOf(desk), name: nameOf(desk), password: desk.key })).catch(() => toast(t("This browser does not allow it."))), "button-small", "lock") : null;
}

function stayBox(desk: Desk): HTMLElement {
  const box = h("input", { type: "checkbox", checked: savedShop() !== null, on: { change: () => void (async () => {
    if (!box.checked) return forgetShop();
    await saveShop(desk.key, nameOf(desk)).then(() => toast(t("You stay signed in on this device.")), () => { box.checked = false; toast(t("This browser does not allow it.")); });
  })() } });
  return h("div", {}, h("label", { class: "check" }, box, h("span", {}, t("Keep me signed in on this device"))), h("p", { class: "hint" }, t("Only on a device of your own: whoever uses this browser can open your shop.")));
}

/** Shown in full this once. There is no account here, so nobody could send it again. */
export function welcomePanel(desk: Desk): HTMLElement {
  return panel(t("Your shop is open. This is its password"), h("p", {}, t("It opens your shop on any device. Save it now: we keep only a scrambled copy, so we cannot send it to you later.")),
    copyRow(desk.key), h("div", { class: "shop-actions" }, keepButton(desk), downloadButton(desk)), stayBox(desk));
}

export function keyView(desk: Desk, holder: HTMLElement, change: (key: string | null) => void): void {
  const note = problem();
  const rotate = button(t("Change the password"), () => void (async () => {
    if (!(await confirmed(t("Change the password of this shop?"), t("The one you use now stops working at once, also in your apps and servers."), t("Change it")))) return;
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
  const place = h("div", {});
  const hide = (): void => place.replaceChildren(h("div", { class: "copy-row" }, h("code", {}, `${desk.key.slice(0, 9)}${"\u2022".repeat(12)}${desk.key.slice(-4)}`), button(t("Show it"), () => place.replaceChildren(copyRow(desk.key), h("p", { class: "hint" }, t("This page can show it because you signed in with it. We cannot."))), "button-small")));
  hide();
  holder.replaceChildren(
    panel(t("Password of your shop"), h("p", {}, t("It opens your shop on any device. For developers it is also the API key: use it on your server, never in a page or an app that others can open.")), place, h("div", { class: "shop-actions" }, keepButton(desk), downloadButton(desk))),
    panel(t("On this device"), stayBox(desk)),
    panel(t("If somebody else may have it"), h("p", {}, t("Change it. Products, customers and links you already sent keep working.")), h("div", { class: "shop-actions" }, rotate, remove), note),
  );
}
