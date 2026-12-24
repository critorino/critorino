import assert from "node:assert/strict";
import { test } from "node:test";

import { doubtful, isDue, nextDue, paidLately, readPeople, unpaid, writePeople, type PayoutRun } from "../src/payouts.ts";

const ANA = "0x927FcC1d1860E22448E7031cd74D47695178eADA";
const LUIS = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";
const isAddress = (value: string): boolean => /^0x[0-9a-fA-F]{40}$/.test(value);
const read = (text: string) => readPeople(text, 6, isAddress);

test("a list is read however a spreadsheet or a person writes it", () => {
  const { people, problems, total } = read(`Address\tAmount\tName\n${ANA}\t1200.50\tAna Lopez\n\nLuis; 800 ; ${LUIS}\n`);
  assert.deepEqual(problems, []);
  assert.deepEqual(people, [{ to: ANA, amount: "1200.5", name: "Ana Lopez" }, { to: LUIS, amount: "800", name: "Luis" }]);
  assert.equal(total, 2_000_500_000n);
  assert.deepEqual(read(writePeople(people)).people, people);
});

test("a spreadsheet in Spanish keeps its decimal commas, and a name its own comma", () => {
  const { people, problems } = read([`${ANA}\t1.250,50\tLopez, Ana`, `${LUIS};12,5;Luis`].join("\n"));
  assert.deepEqual(problems, []);
  assert.deepEqual(people, [{ to: ANA, amount: "1250.5", name: "Lopez, Ana" }, { to: LUIS, amount: "12.5", name: "Luis" }]);
  assert.match(read(`${ANA}\t1,250\tAna`).problems[0]!.text, /needs an amount/, "one thousand and something, or one and a bit");
  assert.match(read(`3\t${ANA}\t1.250,50\tAna`).problems[0]!.text, /more than one number/, "the row number is not the amount");
});

test("what would pay wrongly is pointed out with its line", () => {
  const { problems, people } = read([`${ANA}, 10`, `${ANA.toLowerCase()}, 5`, "0x123, 5", `${LUIS}, 1.250,00`, `${LUIS}`, `${LUIS}, 0`, `${LUIS}, 1.1234567`, `${LUIS}, 1,250.00`].join("\n"));
  assert.deepEqual(people, [{ to: ANA, amount: "10", name: "" }]);
  assert.deepEqual(problems.map(({ line }) => line), [2, 3, 4, 5, 6, 7, 8]);
  assert.match(problems[2]!.text, /more than one number/);
  assert.match(problems[0]!.text, /repeats the address of line 1/);
});

test("a list comes due every week or every month, on the last day when the month is short", () => {
  assert.equal(nextDue("2026-12-28", "week"), "2027-01-04");
  assert.equal(nextDue("2026-12-15", "month"), "2027-01-15");
  assert.equal(nextDue("2027-01-31", "month"), "2027-02-28");
  assert.equal(nextDue("2027-02-28", "month", 31), "2027-03-31");
  assert.equal(nextDue("2026-12-15", null), null);
  const list = { id: "a", name: "Team", network: "BASE", asset: "USDC", people: [], every: "month" as const, next: "2026-12-22" };
  assert.deepEqual(["2026-12-21", "2026-12-22", "2027-01-02"].map((day) => isDue(list, day)), [false, true, true]);
});

test("only what surely did not go out can be sent again", () => {
  const line = (to: string, status: PayoutRun["lines"][number]["status"]) => ({ to, amount: "5", name: "", status });
  const run: PayoutRun = { id: "r", list: null, name: "x", at: 1_000, network: "BASE", asset: "USDC", from: "0x", lines: [line("a", "sent"), line("b", "failed"), line("c", "unsure"), line("d", "sending"), line("e", "waiting")] };
  assert.deepEqual(unpaid(run).map(({ to }) => to), ["b", "e"]);
  assert.deepEqual(doubtful(run).map(({ to }) => to), ["c", "d"]);
  const people = ["a", "b", "c", "d", "e"].map((to) => ({ to, amount: "5", name: "" }));
  assert.deepEqual(paidLately([run], { network: "BASE", asset: "USDC" }, people, 2_000).map(({ to }) => to), ["a", "c", "d"]);
  assert.deepEqual(paidLately([run], { network: "BASE", asset: "USDC" }, people, 1_000 + 21 * 3_600_000), []);
  assert.deepEqual(paidLately([run], { network: "BASE", asset: "USDT" }, people, 2_000), []);
});
