import { mountIcons } from "../lib/icons.ts";
import { bindMenus, byId, copyText, toast } from "../lib/dom.ts";
import { explain, f, pageLocale, t } from "../lib/page-language.ts";
import { solveChallenge } from "../lib/pow.ts";
import { keep, recall } from "../lib/store.ts";

interface Message {
  from: "customer" | "support";
  body: string;
  at: string;
}

interface Ticket {
  id: string;
  topic: string;
  reference: string | null;
  status: "open" | "answered" | "closed";
  createdAt: string;
  updatedAt: string;
  messages: Message[];
}

interface Saved {
  id: string;
  token: string;
  topic: string;
  at: string;
}

const API = document.querySelector<HTMLMetaElement>('meta[name="critorino-api"]')?.content.replace(/\/+$/, "") ?? "";
const STORE = "critorino.support";
const NEEDS_REFERENCE = new Set(["payment", "card", "conversion", "buy"]);
const TOPIC_NAMES: Record<string, string> = { payment: t("Payment link"), card: t("Card payment"), conversion: t("Paying with another coin"), buy: t("Buying crypto"), api: t("The API"), other: t("Something else") };
const STATUS: Record<Ticket["status"], [string, string]> = { open: [t("Waiting for us"), "tag"], answered: [t("Answered"), "tag tag-live"], closed: [t("Solved"), "tag tag-paid"] };

class Failure extends Error {}

async function call<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API}${path}`, {
      ...init,
      credentials: "omit",
      referrerPolicy: "no-referrer",
      headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new Failure(t("Support did not answer. Check your connection and try again."));
  }
  const body = (await response.json().catch(() => ({}))) as T & { error?: { message?: string; hint?: string } };
  if (!response.ok) throw new Failure([body.error?.message, body.error?.hint].filter(Boolean).join(" ") || f("Support answered {status}.", { status: response.status }));
  return body;
}

function saved(): Saved[] {
  const list = recall<Saved[]>(STORE);
  return Array.isArray(list) ? list.filter((item) => /^tk_[0-9a-f]{16}$/.test(item.id) && /^[0-9a-f]{48}$/.test(item.token)) : [];
}

function remember(item: Saved): void {
  keep(STORE, [item, ...saved().filter((other) => other.id !== item.id)].slice(0, 10));
}

const linkFor = (item: Pick<Saved, "id" | "token">): string => `${location.origin}${location.pathname}#${item.id}.${item.token}`;
const when = (iso: string): string => new Date(iso).toLocaleString(pageLocale, { dateStyle: "medium", timeStyle: "short" });

function showRecent(): void {
  const list = saved();
  byId("recent").hidden = !list.length;
  byId("recent-list").replaceChildren(...list.map((item) => {
    const row = document.createElement("li");
    const link = Object.assign(document.createElement("a"), { href: `#${item.id}.${item.token}`, textContent: `${TOPIC_NAMES[item.topic] ?? t("Ticket")}, ${when(item.at)}` });
    row.append(link);
    return row;
  }));
}

function topic(): string {
  return document.querySelector<HTMLInputElement>('input[name="topic"]:checked')?.value ?? "other";
}

function syncTopic(): void {
  const required = NEEDS_REFERENCE.has(topic());
  byId("reference-label").textContent = required ? t("Reference") : t("Reference (optional)");
  byId<HTMLInputElement>("ticket-reference").required = required;
}

function setBusy(button: HTMLButtonElement, busy: boolean, label: string): void {
  button.disabled = busy;
  button.textContent = label;
}

async function openTicket(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const error = byId("ticket-error");
  const button = byId<HTMLButtonElement>("ticket-submit");
  const reference = byId<HTMLInputElement>("ticket-reference").value.trim();
  const message = byId<HTMLTextAreaElement>("ticket-message").value.trim();
  const email = byId<HTMLInputElement>("ticket-email").value.trim();
  error.classList.remove("is-busy");
  if (NEEDS_REFERENCE.has(topic()) && !reference) {
    error.textContent = t("Paste the payment's reference so we can find it.");
    byId("ticket-reference").focus();
    return;
  }
  if (message.length < 10) {
    error.textContent = t("Describe what happened in at least 10 characters.");
    byId("ticket-message").focus();
    return;
  }
  setBusy(button, true, t("Checking this isn't automated…"));
  error.textContent = "";
  try {
    const { challenge, difficulty } = await call<{ challenge: string; difficulty: number }>("/api/v1/support/challenge");
    const nonce = await solveChallenge(challenge, difficulty);
    setBusy(button, true, t("Opening…"));
    const opened = await call<{ id: string; token: string; createdAt: string }>("/api/v1/support/tickets", {
      method: "POST",
      body: JSON.stringify({ topic: topic(), reference, message, email, challenge, nonce }),
    });
    const item = { id: opened.id, token: opened.token, topic: topic(), at: opened.createdAt };
    remember(item);
    byId("ticket-form").hidden = true;
    byId("ticket-opened").hidden = false;
    byId("opened-link").textContent = linkFor(item);
    byId<HTMLAnchorElement>("opened-go").href = `#${item.id}.${item.token}`;
    showRecent();
  } catch (failure) {
    error.textContent = failure instanceof Failure ? explain(failure) : t("Something went wrong. Try again.");
  } finally {
    setBusy(button, false, t("Open ticket"));
  }
}

function renderTicket(ticket: Ticket): void {
  byId("thread-title").textContent = TOPIC_NAMES[ticket.topic] ?? t("Your ticket");
  byId("thread-meta").textContent = [ticket.reference ? f("Reference {id}", { id: ticket.reference }) : "", f("Opened {date}", { date: when(ticket.createdAt) })].filter(Boolean).join(" · ");
  const [label, className] = STATUS[ticket.status];
  Object.assign(byId("thread-status"), { textContent: label, className });
  byId("thread-messages").replaceChildren(...ticket.messages.map((message) => {
    const item = document.createElement("li");
    item.className = `support-message is-${message.from}`;
    const head = document.createElement("p");
    head.className = "support-message-head";
    head.append(Object.assign(document.createElement("strong"), { textContent: message.from === "support" ? t("Critorino support") : t("You") }), Object.assign(document.createElement("time"), { dateTime: message.at, textContent: when(message.at) }));
    const body = Object.assign(document.createElement("p"), { className: "support-message-body", textContent: message.body });
    item.append(head, body);
    return item;
  }));
  byId("ticket-close").hidden = ticket.status === "closed";
}

async function showTicket(id: string, token: string): Promise<void> {
  byId("ticket-form").hidden = true;
  byId("ticket-opened").hidden = true;
  const view = byId("ticket-view");
  view.hidden = false;
  byId("thread-messages").replaceChildren();
  byId("thread-meta").textContent = t("Loading…");
  try {
    renderTicket(await call<Ticket>(`/api/v1/support/tickets/${id}`, {}, token));
  } catch {
    byId("thread-title").textContent = t("We couldn't open this ticket");
    byId("thread-meta").textContent = t("Check that you copied the whole link. Tickets are deleted 90 days after the last message.");
    byId("reply-form").hidden = true;
    return;
  }
  byId("reply-form").hidden = false;
  const form = byId<HTMLFormElement>("reply-form");
  form.onsubmit = async (event) => {
    event.preventDefault();
    const field = byId<HTMLTextAreaElement>("reply-message");
    const button = byId<HTMLButtonElement>("reply-submit");
    const error = byId("reply-error");
    if (field.value.trim().length < 10) {
      error.textContent = t("Write at least 10 characters.");
      return;
    }
    setBusy(button, true, t("Sending…"));
    try {
      renderTicket(await call<Ticket>(`/api/v1/support/tickets/${id}/messages`, { method: "POST", body: JSON.stringify({ message: field.value.trim() }) }, token));
      field.value = "";
      error.textContent = "";
    } catch (failure) {
      error.textContent = failure instanceof Failure ? explain(failure) : t("Something went wrong. Try again.");
    } finally {
      setBusy(button, false, t("Send reply"));
    }
  };
  byId("ticket-close").onclick = async () => {
    try {
      renderTicket(await call<Ticket>(`/api/v1/support/tickets/${id}/close`, { method: "POST" }, token));
      byId("reply-error").textContent = "";
      toast(t("Marked as solved."));
    } catch (failure) {
      byId("reply-error").textContent = failure instanceof Failure ? explain(failure) : t("Something went wrong. Try again.");
    }
  };
}

function route(): void {
  const [id, token] = location.hash.slice(1).split(".");
  if (id && token && /^tk_[0-9a-f]{16}$/.test(id) && /^[0-9a-f]{48}$/.test(token)) {
    void showTicket(id, token);
    return;
  }
  byId("ticket-view").hidden = true;
  byId("ticket-opened").hidden = true;
  byId("ticket-form").hidden = false;
  const about = new URLSearchParams(location.hash.slice(1));
  const chosen = Array.from(document.querySelectorAll<HTMLInputElement>('input[name="topic"]')).find((input) => input.value === about.get("topic"));
  if (!chosen) return;
  chosen.checked = true;
  syncTopic();
  byId<HTMLInputElement>("ticket-reference").value = (about.get("reference") ?? "").slice(0, 128);
}

mountIcons();
bindMenus();
showRecent();
syncTopic();
byId("topics").addEventListener("change", syncTopic);
byId<HTMLFormElement>("ticket-form").addEventListener("submit", (event) => void openTicket(event));
byId("ticket-message").addEventListener("input", () => {
  byId("message-count").textContent = `${byId<HTMLTextAreaElement>("ticket-message").value.length} / 4000`;
});
byId("opened-copy").addEventListener("click", async () => toast((await copyText(byId("opened-link").textContent ?? "")) ? t("Link copied.") : t("Copy failed. Select the link and copy it.")));
addEventListener("hashchange", route);
route();
