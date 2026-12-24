import { keep, recall } from "../lib/store.ts";

/* Sells one product on any web page. Built on its own as /unlock.js, for pages of other people:

     <script src="https://critorino.com/unlock.js" data-product="prd_..." defer></script>
     <div data-locked hidden>Only people who paid see this.</div>

   Nothing secret is in it: the product's id is public. What is hidden in the page can be found by a curious person, so
   the page can also show the product's own text, which arrives only after paying, in <div data-delivers></div>. */

interface Offer { kind: "once" | "subscription" | "credits"; name: string; price: string; months: number | null; credits: number | null; forSale: boolean }
interface Held { paid: boolean; status: string; until: string | null; credits: number | null; delivers: string | null; payment: { checkoutUrl: string | null } | null }

const API = "%API_URL%/api/v1";
const POLL_MS = 8_000;
const PASS = /^pass_[0-9a-f]{20}_[0-9a-f]{32}$/;
const script = document.currentScript as HTMLScriptElement | null;
const product = script?.dataset["product"] ?? "";
const spanish = (script?.dataset["lang"] || document.documentElement.lang || navigator.language).toLowerCase().startsWith("es");
const say = (english: string, other: string): string => (spanish ? other : english);
const STORE = `critorino.pass.${product}`;

let pass = recall<string>(STORE);
let held: Held | null = null;
let timer = 0;

class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function ask<T>(path: string, body?: unknown, headers: Record<string, string> = {}): Promise<T> {
  const response = await fetch(`${API}/${path}`, {
    method: body === undefined ? "GET" : "POST", credentials: "omit", referrerPolicy: "no-referrer",
    headers: { ...(pass && path.startsWith("pass") ? { authorization: `Bearer ${pass}` } : {}), ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const answer = (await response.json().catch(() => ({}))) as T & { error?: { message: string } };
  if (!response.ok) throw new Refused(response.status, answer.error?.message ?? String(response.status));
  return answer;
}

const all = (selector: string): HTMLElement[] => Array.from(document.querySelectorAll<HTMLElement>(selector));

function price(offer: Offer): string {
  const amount = new Intl.NumberFormat(spanish ? "es-CO" : "en-US", { style: "currency", currency: "USD" }).format(Number(offer.price));
  if (offer.kind === "credits") return say(`${amount} for ${offer.credits} credits`, `${amount} por ${offer.credits} créditos`);
  if (offer.kind === "subscription") return offer.months === 1 ? say(`${amount} a month`, `${amount} al mes`) : say(`${amount} for ${offer.months} months`, `${amount} por ${offer.months} meses`);
  return amount;
}

async function buy(): Promise<void> {
  const sale = await ask<{ pass: string; payment: { checkoutUrl: string | null } }>(`products/${product}/buy`, { ...(pass ? { pass } : {}), returnUrl: window.location.href.split("#")[0] });
  pass = sale.pass;
  keep(STORE, pass);
  if (sale.payment.checkoutUrl) window.location.assign(sale.payment.checkoutUrl);
}

/** Uses up credits. The same id never charges twice. Resolves to how many are left, and rejects when there are too few. */
async function spend(credits = 1, id: string = crypto.randomUUID()): Promise<number> {
  const { credits: left } = await ask<{ credits: number }>("pass/spend", { credits }, { "idempotency-key": id });
  if (held) held = { ...held, credits: left, paid: left > 0 };
  return left;
}

function box(): HTMLElement {
  const [given] = all("[data-unlock]");
  if (given) return given;
  const made = document.createElement("div");
  made.dataset["unlock"] = "";
  const [locked] = all("[data-locked]");
  if (locked) locked.before(made);
  else script?.after(made);
  return made;
}

function part<K extends keyof HTMLElementTagNameMap>(tag: K, text: string, look: Partial<CSSStyleDeclaration>, run?: () => void): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  node.textContent = text;
  Object.assign(node.style, { font: "inherit" }, look);
  if (run) node.addEventListener("click", run);
  return node;
}

function draw(place: HTMLElement, offer: Offer): void {
  const note = part("p", "", { margin: "8px 0 0", fontSize: "0.9em" });
  note.setAttribute("role", "alert");
  const waiting = held?.payment?.checkoutUrl ?? null;
  const main = part("button", waiting ? say("Finish the payment", "Terminar el pago") : say(`Unlock for ${price(offer)}`, `Desbloquear por ${price(offer)}`),
    { padding: "12px 22px", border: "0", borderRadius: "999px", background: script?.dataset["color"] ?? "#111510", color: script?.dataset["ink"] ?? "#cbfa47", fontWeight: "600", cursor: "pointer" }, () => {
      main.disabled = true;
      note.textContent = "";
      (waiting ? Promise.resolve(window.location.assign(waiting)) : buy()).catch((error: unknown) => {
        note.textContent = error instanceof Refused && error.status < 500 && !spanish ? error.message : say("The payment could not start. Nothing was charged. Try again in a few minutes.", "No se pudo iniciar el pago. No se cobró nada. Intenta de nuevo en unos minutos.");
      }).finally(() => { main.disabled = false; });
    });
  const input = part("input", "", { padding: "10px 12px", border: "1px solid currentColor", borderRadius: "8px", background: "transparent", color: "inherit", minWidth: "0", flex: "1 1 220px" });
  input.placeholder = "pass_...";
  input.setAttribute("aria-label", say("Your pass", "Tu pase"));
  const open = part("form", "", { display: "none", gap: "8px", flexWrap: "wrap", marginTop: "10px", maxWidth: "460px" });
  open.append(input, part("button", say("Open", "Abrir"), { padding: "10px 18px", borderRadius: "999px", border: "1px solid currentColor", background: "transparent", color: "inherit", cursor: "pointer" }));
  open.addEventListener("submit", (event) => {
    event.preventDefault();
    const typed = input.value.trim();
    if (!PASS.test(typed)) { note.textContent = say("That pass does not open anything. Check that you copied all of it.", "Ese pase no abre nada. Revisa que lo copiaste completo."); return; }
    pass = typed;
    void check(offer).then((paid) => {
      if (paid) keep(STORE, typed);
      else note.textContent = say("That pass does not open this.", "Ese pase no abre esto.");
    });
  });
  const already = part("button", say("I already paid", "Ya pagué"), { display: "block", marginTop: "10px", padding: "8px 0", border: "0", background: "none", color: "inherit", textDecoration: "underline", cursor: "pointer" }, () => { open.style.display = open.style.display === "none" ? "flex" : "none"; input.focus(); });
  already.type = "button";
  main.type = "button";
  place.replaceChildren(...(offer.forSale ? [main] : [part("p", say("This is not for sale right now.", "Esto no está a la venta en este momento."), {})]), already, open, note);
}

function show(offer: Offer): boolean {
  const paid = held?.paid ?? false;
  for (const element of all("[data-locked]")) element.hidden = !paid;
  for (const element of all("[data-delivers]")) { element.textContent = held?.delivers ?? ""; element.style.whiteSpace = "pre-line"; }
  for (const element of all("[data-pass]")) element.textContent = paid ? pass : "";
  const place = box();
  place.hidden = paid;
  if (!paid) draw(place, offer);
  document.dispatchEvent(new CustomEvent("critorino", { detail: { paid, until: held?.until ?? null, credits: held?.credits ?? null, pass } }));
  return paid;
}

async function check(offer: Offer): Promise<boolean> {
  window.clearTimeout(timer);
  if (pass) {
    try {
      held = await ask<Held>("pass");
    } catch (error) {
      if (error instanceof Refused && error.status === 401) { held = null; pass = null; }
      else timer = window.setTimeout(() => void check(offer), POLL_MS);
    }
  }
  if (held?.status === "waiting") timer = window.setTimeout(() => void check(offer), POLL_MS);
  return show(offer);
}

async function start(): Promise<void> {
  if (!/^prd_[0-9a-f]{20}$/.test(product)) return console.error("Critorino: add data-product=\"prd_...\" to the script.");
  for (const element of all("[data-locked]")) element.hidden = true;
  const offer = await ask<Offer>(`products/${product}`);
  await check(offer);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void check(offer); });
}

Object.assign(window, { Critorino: { buy, spend, paid: () => held?.paid ?? false, status: () => held } });
const begin = (): void => void start().catch((error: unknown) => console.error("Critorino:", (error as Error).message));
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", begin);
else begin();
