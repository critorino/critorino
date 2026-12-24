export type Cell = string | Node | { text: string; className?: string; title?: string };

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = "", text = ""): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function cellNode(cell: Cell): Node {
  if (typeof cell === "string") return document.createTextNode(cell);
  if (cell instanceof Node) return cell;
  const span = el("span", cell.className ?? "", cell.text);
  if (cell.title) span.title = cell.title;
  return span;
}

const NUMERIC_COLUMNS = new Set(["Amount", "Value", "Balance"]);

export function renderTable(table: HTMLTableElement, head: readonly string[], rows: readonly Cell[][], empty: string): void {
  const thead = el("thead");
  const headRow = el("tr");
  for (const title of head) {
    const th = el("th", NUMERIC_COLUMNS.has(title) ? "num" : "", title);
    th.scope = "col";
    headRow.append(th);
  }
  thead.append(headRow);
  const tbody = el("tbody");
  if (!rows.length) {
    const tr = el("tr");
    const td = el("td", "table-empty", empty);
    td.colSpan = head.length;
    tr.append(td);
    tbody.append(tr);
  }
  for (const row of rows) {
    const tr = el("tr");
    row.forEach((cell, position) => {
      const title = head[position] ?? "";
      const td = el("td", NUMERIC_COLUMNS.has(title) ? "num" : "");
      td.dataset["label"] = title;
      td.append(cellNode(cell));
      tr.append(td);
    });
    tbody.append(tr);
  }
  table.replaceChildren(thead, tbody);
}

export function link(text: string, href: string | null, className = "figure"): Node {
  if (!href) return el("span", className, text);
  const anchor = el("a", className, text);
  anchor.href = href;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  return anchor;
}

export function shortText(value: string, lead = 8, tail = 6): string {
  return value.length > lead + tail + 1 ? `${value.slice(0, lead)}…${value.slice(-tail)}` : value;
}
