import { offerCeiling } from "@critorino/chains/evm";
import { checkPayout, sendPayout, type PayoutOptions } from "@critorino/chains/payout";
import { formatAtomic, parseAmountToAtomic } from "@critorino/core/amounts";
import { decimalsFor, explorerLink, type Network } from "@critorino/core/networks";
import { doubtful, isDue, keepRuns, nextDue, paidLately, PEOPLE_MAX, readPeople, unpaid, writePeople, type LineStatus, type PayoutList, type PayoutPerson, type PayoutRun, type ReadList } from "@critorino/core/payouts";
import { centsUp, dayOf, recipientCheck } from "@critorino/core/spending";

import { byId, toast } from "../../lib/dom.ts";
import { approveTransfer, native, NotApproved } from "../../lib/native.ts";
import { el, link, renderTable, shortText, type Cell } from "../../lib/table.ts";
import { ctx, ensurePrices, formatAmount, formatUsd, refresh, saveNow, usdValue, whileSending } from "../context.ts";
import { confirmAction } from "../dialogs.ts";
import { feeCeiling, validDestination } from "../move.ts";
import { dollars, noteSpent, savedState } from "../saved-keys.ts";
import { watches } from "../scan.ts";
import { bindScheduled, renderScheduled, type LaterPlan } from "./scheduled.ts";
import { signingFields, type Signing } from "../signing.ts";

/* Paying a list of people from one address. Each line is written down before it is sent, so nobody is paid twice by a page
   that closed halfway. */

interface Checked {
  signature: string;
  gasPrice: bigint | null;
  bitcoinFee: bigint | null;
}

const field = <T extends HTMLElement = HTMLInputElement>(id: string): T => byId<T>(id);
const value = (id: string): string => field<HTMLSelectElement>(id).value;
const today = (): string => dayOf(new Date());

let signing: Signing;
let checked: Checked | null = null;
let sending = false;
let editing: string | null = null;
/** The payout just made, shown open. */
let openRun: string | null = null;
/** The network or coin was chosen by the person, so a refresh leaves it alone. */
let picked = false;

const network = (): Network | undefined => ctx().networks.find((entry) => entry.id === value("payout-network"));

function setError(text: string): void {
  byId("payout-error").textContent = text;
}

function invalidate(): void {
  checked = null;
  field<HTMLButtonElement>("payout-send").disabled = true;
}

function balances(chosen: Network, asset: string): { index: number; address: string; held: bigint }[] {
  return (ctx().vault.data.scan?.rows ?? [])
    .filter((row) => row.network === chosen.id && row.assets[asset] && row.assets[asset] !== "0")
    .map((row) => ({ index: row.index, address: row.address, held: BigInt(row.assets[asset] ?? "0") }))
    .sort((a, b) => (a.held < b.held ? 1 : -1));
}

function fillAssets(keep = value("payout-asset")): void {
  const chosen = network();
  const assets = chosen ? [...Object.keys(chosen.tokens), ...chosen.nativeAssets] : [];
  field<HTMLSelectElement>("payout-asset").replaceChildren(...assets.map((asset) => new Option(asset, asset)));
  if (assets.includes(keep)) field<HTMLSelectElement>("payout-asset").value = keep;
  fillSources();
}

function fillSources(): void {
  invalidate();
  signing.arrange();
  const chosen = network();
  const asset = value("payout-asset");
  const select = field<HTMLSelectElement>("payout-from");
  const keep = select.value;
  const rows = chosen ? balances(chosen, asset) : [];
  select.replaceChildren(...rows.map((row) => new Option(`${row.index} · ${shortText(row.address)} · ${formatAmount(row.held, decimalsFor(chosen!, asset))} ${asset}`, String(row.index))));
  if (rows.some((row) => String(row.index) === keep)) select.value = keep;
  if (!rows.length) select.replaceChildren(new Option(ctx().vault.data.scan ? `No address holds ${asset} here` : "Refresh balances first", ""));
  renderPeople();
  void renderScheduled(false);
}

function read(): ReadList {
  const chosen = network();
  if (!chosen) return { people: [], problems: [], total: 0n };
  return readPeople(field<HTMLTextAreaElement>("payout-people").value, decimalsFor(chosen, value("payout-asset")), (text) => validDestination(chosen, text));
}

function renderPeople(): void {
  const { people, problems, total } = read();
  const chosen = network();
  const asset = value("payout-asset");
  const usd = chosen ? usdValue(total, decimalsFor(chosen, asset), asset) : null;
  byId("payout-total").textContent = people.length ? `${people.length} ${people.length === 1 ? "person" : "people"}, ${formatAmount(total, decimalsFor(chosen!, asset))} ${asset}${usd === null ? "" : `, about ${formatUsd(usd)}`}.` : "";
  byId("payout-problems").replaceChildren(...problems.slice(0, 6).map(({ line, text }) => el("li", "", `Line ${line} ${text}.`)));
}

/** The list as it would be signed for a later day. What the address holds today does not matter yet. */
function preparedForLater(): LaterPlan {
  const chosen = network();
  const asset = value("payout-asset");
  const { people, problems, total } = read();
  if (!chosen) throw new Error("Choose a network.");
  if (problems.length) throw new Error(`Line ${problems[0]!.line} ${problems[0]!.text}.`);
  if (!people.length) throw new Error("Write one person on each line: address, amount and, if you like, a name.");
  const from = balances(chosen, asset).find((row) => String(row.index) === value("payout-from"));
  if (!from) throw new Error(`Choose the address that pays. It needs some ${asset} in it to be on the list.`);
  if (people.some((person) => person.to.toLowerCase() === from.address.toLowerCase())) throw new Error("The address that pays is in the list.");
  return { network: chosen, asset, from: from.address, people, total, name: field("payout-name").value.trim() || "Payout", key: () => signing.keyAt(chosen, from.index) };
}

interface Prepared {
  people: PayoutPerson[];
  total: bigint;
  options: Omit<PayoutOptions, "onLine">;
  chosen: Network;
  asset: string;
  signature: string;
}

function prepare(): Prepared {
  const chosen = network();
  if (!chosen) throw new Error("Choose a network.");
  const asset = value("payout-asset");
  const { people, problems, total } = read();
  if (problems.length) throw new Error(`Line ${problems[0]!.line} ${problems[0]!.text}.`);
  if (!people.length) throw new Error("Write one person on each line: address, amount and, if you like, a name.");
  const decimals = decimalsFor(chosen, asset);
  const from = balances(chosen, asset).find((row) => String(row.index) === value("payout-from"));
  if (!from) throw new Error(`Choose the address that pays. If none holds ${asset}, refresh the balances or move some there first.`);
  if (from.held < total) throw new Error(`That address holds ${formatAmount(from.held, decimals)} ${asset} and the list adds up to ${formatAmount(total, decimals)}. Move funds into it first.`);
  if (people.some((person) => person.to.toLowerCase() === from.address.toLowerCase())) throw new Error("The address that pays is in the list.");
  const token = chosen.nativeAssets.includes(asset) ? null : chosen.tokens[asset] ?? null;
  return {
    people, total, chosen, asset,
    options: {
      network: chosen, from: signing.keyAt(chosen, from.index), token, asset, decimals, mainnet: ctx().env === "mainnet",
      lines: people.map((person) => ({ to: person.to, amount: parseAmountToAtomic(person.amount, decimals) ?? 0n })),
    },
    signature: JSON.stringify([chosen.id, asset, from.address, people, signing.usingSaved()]),
  };
}

const worth = (plan: Prepared): number | null => {
  const usd = usdValue(plan.total, plan.options.decimals, plan.asset);
  return usd === null ? null : centsUp(usd);
};

const NAMES: Record<LineStatus | "ready", [text: string, className: string]> = {
  ready: ["Ready", "tag"], waiting: ["Not sent", "tag"], sending: ["Sending", "tag"], sent: ["Sent", "tag tag-paid"], unsure: ["Unsure", "tag tag-danger"], failed: ["Failed", "tag tag-danger"],
};

function renderLines(holder: HTMLElement, chosen: Network | undefined, asset: string, lines: readonly (PayoutPerson & { status: LineStatus | "ready"; txHash?: string; reason?: string })[], note: string | null): void {
  const known = ctx().vault.data.recipients;
  const rows: Cell[][] = lines.map((line) => {
    const about = recipientCheck(known, line.to);
    const [text, className] = NAMES[line.status];
    return [
      line.name || shortText(line.to),
      { text: `${line.amount} ${asset}`, className: "figure" },
      { text, className },
      line.txHash && chosen ? link(shortText(line.txHash, 10, 8), explorerLink(chosen, "tx", line.txHash))
        : line.reason ?? (about.state === "alike" ? `${shortText(line.to)} looks like ${shortText(about.other)}, and it is not` : about.state === "new" && line.status === "ready" ? `${shortText(line.to)}, new address` : shortText(line.to)),
    ];
  });
  const table = el("table", "table");
  renderTable(table, ["Who", "Amount", "Result", "Detail"], rows, "Nobody yet.");
  const wrap = el("div", "table-wrap");
  wrap.append(table);
  holder.replaceChildren(...(note ? [el("p", "hint", note)] : []), wrap);
}

async function check(): Promise<void> {
  setError("");
  invalidate();
  const button = field<HTMLButtonElement>("payout-check");
  const holder = byId("payout-plan");
  button.disabled = true;
  try {
    await signing.unlock(() => holder.replaceChildren(el("p", "hint", "Opening the saved key...")));
    holder.replaceChildren(el("p", "hint", "Asking the network about each line. Nothing is sent."));
    const plan = prepare();
    await ensurePrices();
    if (signing.usingSaved()) {
      const cents = worth(plan);
      const { left } = savedState();
      if (cents === null) throw new Error("There is no price for this coin right now, so the daily limit cannot be checked. Use the 12 words.");
      if (cents > left) throw new Error(`The list is about ${dollars(cents)}, and ${dollars(left)} of today's limit is left. Use the 12 words for it.`);
    }
    const { problems, fee, gasPrice } = await checkPayout({ ...plan.options, onLine: () => {} });
    const again = paidLately(ctx().vault.data.payoutRuns, { network: plan.chosen.id, asset: plan.asset }, plan.people, Date.now());
    renderLines(holder, plan.chosen, plan.asset, plan.people.map((person, position) => ({ ...person, status: problems[position] ? "failed" as const : "ready" as const, ...(problems[position] ? { reason: problems[position]! } : {}) })),
      fee === null ? "Each transfer pays its network fee from the same address." : `Fees: at most ${formatAmount(fee, decimalsFor(plan.chosen, plan.chosen.nativeAssets[0]!))} ${plan.chosen.nativeAssets[0]}.`);
    const warning = byId("payout-again");
    warning.hidden = !again.length;
    warning.textContent = again.length ? `${again.length === 1 ? `${again[0]!.name || shortText(again[0]!.to)} was` : `${again.length} of these people were`} paid the same amount in the last 20 hours. Look at "Past payouts" below before you pay again.` : "";
    if (problems.some(Boolean)) throw new Error("Fix or remove the lines marked as failed, then check again.");
    checked = { signature: plan.signature, gasPrice, bitcoinFee: plan.chosen.kind === "BITCOIN" ? fee : null };
    field<HTMLButtonElement>("payout-send").disabled = false;
  } catch (error) {
    if (!holder.querySelector("table")) holder.replaceChildren();
    setError(error instanceof Error ? error.message : String(error));
  } finally {
    button.disabled = false;
  }
}

async function send(): Promise<void> {
  if (sending) return;
  setError("");
  const { data } = ctx().vault;
  try {
    const plan = prepare();
    if (!checked || checked.signature !== plan.signature) {
      invalidate();
      throw new Error("Something changed since the check. Check again before paying.");
    }
    const maxGasPriceWei = checked.gasPrice ? offerCeiling(checked.gasPrice) : null;
    const cents = worth(plan);
    const text = `Pay ${formatAmount(plan.total, plan.options.decimals)} ${plan.asset} to ${plan.people.length} ${plan.people.length === 1 ? "person" : "people"} on ${plan.chosen.label}. Blockchain transfers cannot be reversed.`;
    if (native()) {
      const { from, lines } = plan.options;
      await approveTransfer({
        mainnet: plan.options.mainnet, purpose: "transfer", network: plan.chosen.id, asset: plan.asset, to: lines[0]!.to, from: [{ index: from.index ?? 0, address: from.address }], amount: null,
        maxFee: feeCeiling(plan.chosen, plan.options.token, maxGasPriceWei, checked.bitcoinFee).toString(), feeWallet: null, usd: cents === null ? null : (cents / 100).toFixed(2),
        payouts: lines.map((line, position) => ({ to: line.to, amount: line.amount.toString(), name: plan.people[position]!.name })),
      });
    } else if (!(await confirmAction("Pay everyone now?", text, "Pay"))) return;
    sending = true;
    invalidate();
    field<HTMLButtonElement>("payout-check").disabled = true;
    const list = data.payoutLists.find((entry) => entry.id === editing) ?? null;
    const run: PayoutRun = {
      id: crypto.randomUUID(), list: list?.id ?? null, name: field("payout-name").value.trim() || "Payout", at: Date.now(), network: plan.chosen.id, asset: plan.asset, from: plan.options.from.address,
      lines: plan.people.map((person) => ({ ...person, status: "waiting" })),
    };
    data.payoutRuns = keepRuns(data.payoutRuns, run);
    // A list paid late is due next in the future, not once for each time it was missed.
    while (list?.next && isDue(list, today())) list.next = nextDue(list.next, list.every, list.day);
    await saveNow();
    if (signing.usingSaved()) await noteSpent(cents ?? 0);
    const show = (): void => renderLines(byId("payout-plan"), plan.chosen, plan.asset, run.lines, "Keep this open until every line has a result.");
    show();
    await whileSending(() => sendPayout({
      ...plan.options, maxGasPriceWei, feeRate: null,
      onLine: async (position, state) => {
        const line = run.lines[position]!;
        if (state === "sending") line.status = "sending";
        else {
          // Handed over is not paid: until it is in a block it can still be dropped.
          line.status = state.status === "sent" && state.confirmed !== false ? "sent" : state.unsure || state.confirmed === false ? "unsure" : "failed";
          if (state.txHash) line.txHash = state.txHash;
          if (line.status !== "sent" && state.reason) line.reason = state.reason;
          if (line.status === "sent" && recipientCheck(data.recipients, line.to).state !== "known") data.recipients.push(line.to);
        }
        data.payoutRuns = keepRuns(data.payoutRuns, run);
        await saveNow();
        show();
      },
    }));
    const paid = run.lines.filter((line) => line.status === "sent").length;
    byId("payout-plan").replaceChildren();
    openRun = run.id;
    if (list) field("payout-next").value = list.next ?? "";
    toast(paid === run.lines.length ? "Everyone was paid." : `${paid} of ${run.lines.length} were paid. The rest is marked.`);
    void refresh();
  } catch (error) {
    if (!(error instanceof NotApproved)) setError(error instanceof Error ? error.message : String(error));
  } finally {
    sending = false;
    field<HTMLButtonElement>("payout-check").disabled = false;
    signing.reset();
    signing.arrange();
    native()?.close();
    renderLists();
  }
}

function load(list: Pick<PayoutList, "name" | "network" | "asset" | "people"> & Partial<PayoutList>): void {
  editing = list.id ?? null;
  picked = true;
  field("payout-name").value = list.name;
  field<HTMLSelectElement>("payout-network").value = list.network;
  fillAssets(list.asset);
  field<HTMLTextAreaElement>("payout-people").value = writePeople(list.people);
  field<HTMLSelectElement>("payout-every").value = list.every ?? "";
  field("payout-next").value = list.next ?? "";
  byId("payout-next-field").hidden = !list.every;
  byId("payout-plan").replaceChildren();
  byId("payout-again").hidden = true;
  setError("");
  renderPeople();
  invalidate();
  byId("payout-form").scrollIntoView({ block: "start" });
}

async function saveList(): Promise<void> {
  setError("");
  const { data } = ctx().vault;
  const { people, problems } = read();
  const name = field("payout-name").value.trim();
  const every = (value("payout-every") || null) as PayoutList["every"];
  if (!name) return setError("Give the list a name, such as Team.");
  if (problems.length || !people.length) return setError(problems.length ? `Line ${problems[0]!.line} ${problems[0]!.text}.` : "Write at least one person.");
  if (people.length > PEOPLE_MAX) return setError(`One list can have ${PEOPLE_MAX} people.`);
  const next = every ? field("payout-next").value || null : null;
  if (every && !next) return setError("Choose the day it is due first.");
  const list: PayoutList = { id: editing ?? crypto.randomUUID(), name, network: value("payout-network"), asset: value("payout-asset"), people, every, next, ...(next ? { day: Number(next.slice(8)) } : {}) };
  data.payoutLists = [...data.payoutLists.filter((entry) => entry.id !== list.id), list];
  editing = list.id;
  await saveNow();
  renderLists();
  toast("The list is saved, encrypted with the rest of this console.");
}

const button = (text: string, label: string, action: () => void): HTMLElement => {
  const node = el("button", "button button-small", text);
  node.type = "button";
  node.setAttribute("aria-label", label);
  node.addEventListener("click", action);
  return node;
};

function renderLists(): void {
  const { data } = ctx().vault;
  byId("payout-lists-card").hidden = !data.payoutLists.length;
  const total = (list: PayoutList): string => {
    const chosen = ctx().networks.find((entry) => entry.id === list.network);
    if (!chosen) return "";
    const decimals = decimalsFor(chosen, list.asset);
    return `${formatAtomic(list.people.reduce((sum, person) => sum + (parseAmountToAtomic(person.amount, decimals) ?? 0n), 0n), decimals)} ${list.asset}`;
  };
  renderTable(byId<HTMLTableElement>("payout-lists"), ["List", "People", "Total", "Next", ""], data.payoutLists.map((list) => {
    const actions = el("span", "row-actions");
    actions.append(button("Open", `Open ${list.name}`, () => load(list)), button("Delete", `Delete ${list.name}`, async () => {
      if (!(await confirmAction(`Delete ${list.name}`, "What was already paid stays in the record below.", "Delete"))) return;
      data.payoutLists = data.payoutLists.filter((entry) => entry.id !== list.id);
      if (editing === list.id) editing = null;
      await saveNow();
      renderLists();
    }));
    return [list.name, { text: String(list.people.length), className: "figure" }, { text: total(list), className: "figure" }, isDue(list, today()) ? { text: "Due now", className: "tag tag-danger" } : list.next ?? "When you want", actions];
  }), "");

  byId("payout-runs-card").hidden = !data.payoutRuns.length;
  byId("payout-runs").replaceChildren(...data.payoutRuns.map((run) => {
    const chosen = ctx().networks.find((entry) => entry.id === run.network);
    const more = el("details", "more");
    more.open = run.id === openRun;
    const paid = run.lines.filter((line) => line.status === "sent").length;
    more.append(el("summary", "", `${run.name}, ${new Date(run.at).toLocaleString()}: ${paid} of ${run.lines.length} paid`));
    const body = el("div", "stack");
    const holder = el("div", "");
    const doubts = doubtful(run).length;
    renderLines(holder, chosen, run.asset, run.lines, doubts ? `${doubts} ${doubts === 1 ? "line" : "lines"} may have been paid: no answer came back. Look at the address on the blockchain before you pay ${doubts === 1 ? "it" : "them"} again.` : null);
    body.append(holder);
    const rest = unpaid(run);
    if (rest.length) {
      const actions = el("div", "row-actions");
      actions.append(button(rest.length === 1 ? "Try the one not paid again" : `Try the ${rest.length} not paid again`, `Prepare the people of ${run.name} who were not paid`, () => load({ name: run.name, network: run.network, asset: run.asset, people: rest })));
      body.append(actions);
    }
    more.append(body);
    return more;
  }));
}

/** Where the money is, so the form does not open on an empty network. */
function largestHolding(networks: readonly Network[]): { network: string; asset: string } | null {
  let most: { network: string; asset: string; usd: number } | null = null;
  for (const row of ctx().vault.data.scan?.rows ?? []) {
    const chosen = networks.find((entry) => entry.id === row.network);
    for (const [asset, held] of Object.entries(chosen ? row.assets : {})) {
      if (!held || held === "0") continue;
      const usd = usdValue(BigInt(held), decimalsFor(chosen!, asset), asset) ?? 0;
      if (usd > (most?.usd ?? -1)) most = { network: row.network, asset, usd };
    }
  }
  return most;
}

export function dueLists(): PayoutList[] {
  return ctx().vault.data.payoutLists.filter((list) => isDue(list, today()));
}

export function renderPayouts(): void {
  if (sending) return;
  const { keys } = ctx().vault.data;
  const select = field<HTMLSelectElement>("payout-network");
  const keep = select.value;
  const networks = ctx().networks.filter((entry) => keys && !entry.recoveryOnly && !entry.receiveOnly && watches(keys, entry));
  select.replaceChildren(...networks.map((entry) => new Option(entry.label, entry.id)));
  if (networks.some((entry) => entry.id === keep)) select.value = keep;
  const richest = picked ? null : largestHolding(networks);
  if (richest) select.value = richest.network;
  fillAssets(richest?.asset);
  renderLists();
  void renderScheduled();
}

export function bindPayouts(): void {
  signing = signingFields("payout", () => network()?.kind ?? null, invalidate);
  bindScheduled({ plan: preparedForLater, chosen: () => ({ network: network(), asset: value("payout-asset") }), usingSaved: () => signing.usingSaved(), wipe: () => { signing.reset(); signing.arrange(); } });
  field("payout-network").addEventListener("change", () => { picked = true; fillAssets(); });
  field("payout-asset").addEventListener("change", () => { picked = true; fillSources(); });
  field("payout-from").addEventListener("change", invalidate);
  field("payout-people").addEventListener("input", () => { invalidate(); renderPeople(); });
  field("payout-every").addEventListener("change", () => { byId("payout-next-field").hidden = !value("payout-every"); });
  field("payout-check").addEventListener("click", () => void check());
  field("payout-send").addEventListener("click", () => void send());
  field("payout-save").addEventListener("click", () => void saveList());
  field("payout-new").addEventListener("click", () => load({ name: "", network: value("payout-network"), asset: value("payout-asset"), people: [] }));
  window.addEventListener("beforeunload", (event) => { if (sending) event.preventDefault(); });
}
