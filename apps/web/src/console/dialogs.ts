import { byId } from "../lib/dom.ts";

export function confirmAction(title: string, body: string, ok: string): Promise<boolean> {
  const dialog = byId<HTMLDialogElement>("confirm-dialog");
  byId("confirm-title").textContent = title;
  byId("confirm-body").textContent = body;
  byId("confirm-ok").textContent = ok;
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue === "ok"), { once: true });
  });
}

export function closeOnBackdrop(dialog: HTMLDialogElement, before: () => void = () => {}): void {
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog || (!event.clientX && !event.clientY)) return;
    const box = dialog.getBoundingClientRect();
    if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) {
      before();
      dialog.close();
    }
  });
}
