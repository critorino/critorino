function summaryLine(label: string, value: string): HTMLTableRowElement {
  const row = document.createElement("tr");
  const name = document.createElement("th");
  name.scope = "row";
  name.textContent = label;
  const cell = document.createElement("td");
  cell.className = "num";
  cell.textContent = value;
  row.append(name, cell);
  return row;
}

/** Our fee as a figure, and what is already inside the price. */
export function fillFees(body: HTMLElement, percent: string | undefined, service: string, inside: readonly string[], where: string): void {
  body.replaceChildren(...(Number(percent) > 0 ? [summaryLine(service, `${percent}%`)] : []), ...inside.map((label) => summaryLine(label, where)));
}

export function fillSteps(list: HTMLElement, steps: readonly string[], states: readonly string[] = []): void {
  list.replaceChildren(...steps.map((text, index) => {
    const item = document.createElement("li");
    item.textContent = text;
    const state = states[index];
    if (state) item.dataset["state"] = state;
    return item;
  }));
}

export function markProgress(form: HTMLElement, done: Record<string, boolean>): void {
  const parts = Array.from(form.querySelectorAll<HTMLElement>(".compose-part[data-step]"));
  let complete = 0;
  for (const part of parts) {
    const finished = Boolean(done[part.dataset["step"] ?? ""]);
    part.toggleAttribute("data-done", finished);
    if (finished) complete += 1;
  }
  form.style.setProperty("--progress", String(parts.length ? complete / parts.length : 0));
}

export function estimate(amount: string, significant = 4): string {
  const [whole = "0", fraction = ""] = amount.split(".");
  const integer = whole.replace(/^0+(?=\d)/, "");
  if (integer !== "0") {
    if (integer.length >= significant) return integer;
    const kept = fraction.slice(0, significant - integer.length).replace(/0+$/, "");
    return kept ? `${integer}.${kept}` : integer;
  }
  const lead = fraction.search(/[1-9]/);
  if (lead < 0) return "0";
  return `0.${fraction.slice(0, lead + significant).replace(/0+$/, "")}`;
}
