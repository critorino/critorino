/* Translates finished pages at build time. A unit is the whole text of an element, with its inner tags
   as numbers ("See the <1>terms</1>."), so a sentence is never cut and can change its word order. */

type Node = { kind: "raw"; text: string } | { kind: "text"; text: string } | { kind: "tag"; name: string; open: string; close: string; children: Node[] };
type Tag = Extract<Node, { kind: "tag" }>;

const VOID = new Set(["area", "base", "br", "col", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const OPAQUE = new Set(["script", "style", "pre", "code", "svg", "textarea"]);
const TOKEN = /<!--[\s\S]*?-->|<!doctype[^>]*>|<\/?[a-zA-Z][^>]*>|[^<]+/gi;
const LETTERS = /\p{L}{2,}/u;
const ATTRIBUTES = /\b(alt|title|aria-label|placeholder)="([^"]*)"/g;

export type Lookup = (unit: string) => string | null;

function parse(html: string): Node[] {
  const root: Tag = { kind: "tag", name: "", open: "", close: "", children: [] };
  const stack = [root];
  const tokens = html.match(TOKEN) ?? [];
  for (let index = 0; index < tokens.length; index += 1) {
    const token = tokens[index]!;
    const top = stack.at(-1)!;
    if (token.startsWith("<!")) {
      top.children.push({ kind: "raw", text: token });
    } else if (token.startsWith("</")) {
      const name = token.slice(2, -1).trim().toLowerCase();
      if (top.name !== name) throw new Error(`Unbalanced HTML: </${name}> closes <${top.name}>.`);
      top.close = token;
      stack.pop();
    } else if (token.startsWith("<")) {
      const name = /^<([a-zA-Z][\w-]*)/.exec(token)![1]!.toLowerCase();
      const node: Tag = { kind: "tag", name, open: token, close: "", children: [] };
      top.children.push(node);
      if (VOID.has(name) || token.endsWith("/>")) continue;
      if (OPAQUE.has(name)) {
        let inner = "";
        while (index + 1 < tokens.length && tokens[index + 1]!.toLowerCase().replace(/\s/g, "") !== `</${name}>`) inner += tokens[(index += 1)];
        node.children.push({ kind: "raw", text: inner });
        node.close = tokens[(index += 1)] ?? "";
        continue;
      }
      stack.push(node);
    } else {
      top.children.push({ kind: "text", text: token });
    }
  }
  if (stack.length > 1) throw new Error(`Unbalanced HTML: <${stack.at(-1)!.name}> is never closed.`);
  return root.children;
}

const print = (nodes: readonly Node[]): string => nodes.map((node) => (node.kind === "tag" ? node.open + print(node.children) + node.close : node.text)).join("");
const hasText = (nodes: readonly Node[]): boolean => nodes.some((node) => (node.kind === "text" ? LETTERS.test(node.text) : node.kind === "tag" && !OPAQUE.has(node.name) && hasText(node.children)));
const squeeze = (text: string): string => text.replace(/\s+/g, " ");

function unitOf(nodes: readonly Node[]): { key: string; tags: Tag[] } {
  const tags: Tag[] = [];
  const write = (list: readonly Node[]): string => list.map((node) => {
    if (node.kind === "raw") return "";
    if (node.kind === "text") return squeeze(node.text);
    const number = tags.push(node);
    return hasText(node.children) && !OPAQUE.has(node.name) ? `<${number}>${write(node.children)}</${number}>` : `<${number}/>`;
  }).join("");
  return { key: write(nodes).trim(), tags };
}

function rebuild(text: string, tags: readonly Tag[], unit: string): string {
  const used = new Set<number>();
  const result = text.replace(/<(\/?)(\d+)(\/?)>/g, (_match, closing: string, digits: string, empty: string) => {
    const tag = tags[Number(digits) - 1];
    if (!tag) throw new Error(`A translation uses <${digits}>, which its English does not have: ${unit}`);
    used.add(Number(digits));
    return empty ? print([tag]) : closing ? tag.close : tag.open;
  });
  if (used.size !== tags.length) throw new Error(`A translation leaves out a tag of its English: ${unit}`);
  return result;
}

export function translateHtml(html: string, lookup: Lookup, skip: (open: string) => boolean = () => false): { html: string; missing: string[] } {
  const missing = new Set<string>();
  const find = (unit: string): string | null => {
    const found = lookup(unit);
    if (found === null) missing.add(unit);
    return found;
  };
  const attributes = (open: string): string => {
    const pattern = /^<meta\b/.test(open)
      ? (/\b(?:name="(?:description|twitter:\w+)"|property="og:(?:title|description)")/.test(open) && !/twitter:card/.test(open) ? /\b(content)="([^"]*)"/g : null)
      : ATTRIBUTES;
    return pattern ? open.replace(pattern, (whole, name: string, value: string) => (LETTERS.test(value) ? `${name}="${find(value)?.replace(/"/g, "&quot;") ?? value}"` : whole)) : open;
  };
  const walk = (nodes: readonly Node[]): void => {
    for (const node of nodes) {
      if (node.kind !== "tag") continue;
      if (skip(node.open)) continue;
      node.open = attributes(node.open);
      if (OPAQUE.has(node.name)) continue;
      const direct = node.children.some((child) => child.kind === "text" && LETTERS.test(child.text));
      if (!direct) {
        walk(node.children);
        continue;
      }
      const marks = node.children.map((child) => (child.kind === "text" ? child.text.trim() !== "" : hasText([child])));
      const first = marks.indexOf(true);
      const last = marks.lastIndexOf(true);
      const inner = node.children.slice(first, last + 1);
      const { key, tags } = unitOf(inner);
      tags.forEach((tag) => { tag.open = attributes(tag.open); });
      const found = find(key);
      if (found === null) continue;
      const edge = (side: "start" | "end"): string => {
        const child = side === "start" ? inner[0]! : inner.at(-1)!;
        return child.kind === "text" ? (side === "start" ? /^\s*/ : /\s*$/).exec(child.text)![0] : "";
      };
      node.children = [...node.children.slice(0, first), { kind: "raw", text: edge("start") + rebuild(found, tags, key) + edge("end") }, ...node.children.slice(last + 1)];
    }
  };
  const tree = parse(html);
  walk(tree);
  return { html: print(tree), missing: [...missing] };
}
