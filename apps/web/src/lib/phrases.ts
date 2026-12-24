export type Phrases = Readonly<Record<string, string>>;

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const compiled = new WeakMap<Phrases, { pattern: RegExp; names: string[]; value: string }[]>();

function patternsOf(phrases: Phrases) {
  let list = compiled.get(phrases);
  if (!list) {
    list = Object.entries(phrases).filter(([key]) => /\{\w+\}/.test(key)).map(([key, value]) => {
      const names: string[] = [];
      const source = key.split(/(\{\w+\})/).map((part) => {
        const name = /^\{(\w+)\}$/.exec(part)?.[1];
        if (!name) return escape(part);
        names.push(name);
        return "(.+?)";
      }).join("");
      return { pattern: new RegExp(`^${source}$`, "s"), names, value };
    });
    compiled.set(phrases, list);
  }
  return list;
}

export const fill = (text: string, values: Readonly<Record<string, string | number>>): string =>
  text.replace(/\{(\w+)\}/g, (whole, name: string) => (name in values ? String(values[name]) : whole));

/** The translation of a finished text, also when it was made from a phrase with values in it. */
export function findPhrase(phrases: Phrases, text: string): string | null {
  const exact = phrases[text];
  if (exact !== undefined) return exact;
  for (const { pattern, names, value } of patternsOf(phrases)) {
    const match = pattern.exec(text);
    if (!match) continue;
    const values = Object.fromEntries(names.map((name, index) => [name, match[index + 1]!]));
    if ("guide" in values && phrases[values["guide"]!] === undefined) continue;
    return fill(value, Object.fromEntries(Object.entries(values).map(([name, found]) => [name, phrases[found] ?? found])));
  }
  return null;
}
