import { parseAmountToAtomic, formatAtomic, plainAmount } from "./amounts.ts";

/* Paying a list of people: what was typed, when it is due again and what became of each line. */

export interface PayoutPerson {
  to: string;
  /** As written, in the coin. */
  amount: string;
  name: string;
}

export interface PayoutList {
  id: string;
  name: string;
  network: string;
  asset: string;
  people: PayoutPerson[];
  every: "week" | "month" | null;
  /** The day it is due, as 2026-12-31, or null. */
  next: string | null;
  /** The day of the month it was made for, so that the 31st comes back after February. */
  day?: number;
}

/** "sending" was started and its end is not on record; "unsure" was handed over and no answer came. Both may have been paid. */
export type LineStatus = "waiting" | "sending" | "sent" | "unsure" | "failed";

export interface PayoutLineRecord extends PayoutPerson {
  status: LineStatus;
  txHash?: string;
  reason?: string;
}

export interface PayoutRun {
  id: string;
  list: string | null;
  name: string;
  at: number;
  network: string;
  asset: string;
  from: string;
  lines: PayoutLineRecord[];
}

export const PEOPLE_MAX = 200;
const RUNS_KEPT = 50;

export interface ReadList {
  people: PayoutPerson[];
  /** Line number and what is wrong with it. */
  problems: { line: number; text: string }[];
  total: bigint;
}

/** Reads "address, amount, name", with commas, semicolons or tabs, as a spreadsheet pastes it. With the last two, a comma belongs to the amount or the name. */
export function readPeople(text: string, decimals: number, isAddress: (value: string) => boolean): ReadList {
  const people: PayoutPerson[] = [];
  const problems: ReadList["problems"] = [];
  const seen = new Map<string, number>();
  let total = 0n;
  text.split(/\r?\n/).forEach((row, position) => {
    const line = position + 1;
    const columns = /[\t;]/.test(row);
    const cells = row.split(columns ? /[\t;]/ : ",").map((cell) => cell.trim());
    if (!cells.some(Boolean)) return;
    const at = cells.findIndex(isAddress);
    if (at < 0) {
      // The first row of a spreadsheet is often its headings.
      if (position > 0 || /\d{3}/.test(row)) problems.push({ line, text: "has no valid address of this network" });
      return;
    }
    const to = cells[at]!;
    const rest = cells.filter((cell, index) => index !== at && cell !== "");
    const amounts = rest.map((cell) => (columns ? plainAmount(cell) : cell));
    // Between commas "1.250,00" and "1,250.00" arrive in two pieces, and a spreadsheet can number its rows. Paying the first one would be wrong.
    if (amounts.filter((cell) => /^[\d.,\s]+$/.test(cell)).length > 1) return void problems.push({ line, text: "has more than one number. Write 1250.50 for one thousand two hundred and fifty and a half" });
    const amountAt = amounts.findIndex((cell) => /^\d+(?:\.\d+)?$/.test(cell));
    const amount = amounts[amountAt] ?? "";
    let atomic: bigint | null = null;
    try {
      atomic = amount ? parseAmountToAtomic(amount, decimals) : null;
    } catch {
      atomic = null;
    }
    if (atomic === null || atomic <= 0n) return void problems.push({ line, text: `needs an amount with a dot for decimals and at most ${decimals} of them` });
    const key = /^0x|^bc1|^tb1/i.test(to) ? to.toLowerCase() : to;
    const before = seen.get(key);
    if (before !== undefined) return void problems.push({ line, text: `repeats the address of line ${before}. Add the amounts into one line` });
    seen.set(key, line);
    total += atomic;
    people.push({ to, amount: formatAtomic(atomic, decimals), name: rest.filter((_, index) => index !== amountAt).join(" ").slice(0, 60) });
  });
  if (people.length > PEOPLE_MAX) problems.push({ line: PEOPLE_MAX + 1, text: `is past the ${PEOPLE_MAX} people one list can have. Make two lists` });
  return { people, problems, total };
}

export const writePeople = (people: readonly PayoutPerson[]): string => people.map(({ to, amount, name }) => [to, amount, name].filter(Boolean).join(", ")).join("\n");

/** The next day a list is due after being paid. The 31st becomes the last day of a shorter month, and comes back after it. */
export function nextDue(day: string, every: PayoutList["every"], anchor = Number(day.slice(8))): string | null {
  if (!every) return null;
  const [year = 0, month = 1, date = 1] = day.split("-").map(Number);
  if (every === "week") return new Date(Date.UTC(year, month - 1, date + 7)).toISOString().slice(0, 10);
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(anchor, last))).toISOString().slice(0, 10);
}

/** The days a list is paid when it repeats, the first one included. */
export function paydays(first: string, every: PayoutList["every"], times: number): string[] {
  const days = [first];
  while (every && days.length < times) days.push(nextDue(days.at(-1)!, every, Number(first.slice(8)))!);
  return days;
}

export const isDue = (list: PayoutList, today: string): boolean => list.next !== null && list.next <= today;

/** What can be sent again without a doubt: lines that never left, or that the network refused. */
export const unpaid = (run: PayoutRun): PayoutPerson[] => run.lines.filter((line) => line.status === "waiting" || line.status === "failed").map(({ to, amount, name }) => ({ to, amount, name }));
export const doubtful = (run: PayoutRun): PayoutLineRecord[] => run.lines.filter((line) => line.status === "sending" || line.status === "unsure");

export const keepRuns = (runs: readonly PayoutRun[], run: PayoutRun): PayoutRun[] => [run, ...runs.filter((entry) => entry.id !== run.id)].slice(0, RUNS_KEPT);

/** A person paid by this list in the last hours, which usually means somebody is about to pay it twice. */
export function paidLately(runs: readonly PayoutRun[], list: Pick<PayoutList, "network" | "asset">, people: readonly PayoutPerson[], now: number, within = 20 * 3_600_000): PayoutPerson[] {
  const recent = runs.filter((run) => run.network === list.network && run.asset === list.asset && now - run.at < within);
  return people.filter((person) => recent.some((run) => run.lines.some((line) => line.to === person.to && line.amount === person.amount && line.status !== "failed" && line.status !== "waiting")));
}
