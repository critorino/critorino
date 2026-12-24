/* The site's own search for agents. The build does the ranking work, so a server only adds up numbers:
   apps/server/src/agents.rs does the same and tests/conformance checks that both agree. */

export interface SearchEntry {
  url: string;
  title: string;
  heading: string;
  text: string;
  /** The whole page as Markdown. */
  full: string;
}

export interface SearchIndex {
  entries: SearchEntry[];
  /** For each word, pairs of entry number and weight. */
  words: Record<string, [number, number][]>;
}

const MOST_RESULTS = 8;
const LONGEST_QUERY = 200;
const COMMON = new Set("a an and are as at be by can do does for from how i in is it my of on or that the this to what when which who with you your al como con cual de del el en es la las los mi para por que se si sin su un una y".split(" "));

export const wordsOf = (text: string): string[] => text
  .normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
  .split(/[^a-z0-9]+/)
  .filter((word) => word.length > 1 && !COMMON.has(word))
  .map((word) => (word.length > 3 && word.endsWith("s") ? word.slice(0, -1) : word));

export interface Section extends SearchEntry {
  /** What the page is for. It counts when ranking and is not part of the answer. */
  about?: string;
  /** A page that exists in English too. It comes after it when a question has only names in it. */
  translated: boolean;
}

export function buildIndex(sections: Section[]): SearchIndex {
  const entries = sections.map(({ about: _about, translated: _translated, ...entry }) => entry);
  const counts = sections.map((entry) => {
    const found = new Map<string, number>();
    for (const [text, worth] of [[entry.title, 2], [entry.heading, 3], [entry.about ?? "", 3], [entry.text, 1]] as const) {
      for (const word of wordsOf(text)) found.set(word, (found.get(word) ?? 0) + worth);
    }
    return found;
  });
  const words = new Map<string, [number, number][]>();
  counts.forEach((found, entry) => {
    const length = 1 + wordsOf(entries[entry]?.text ?? "").length / 150;
    for (const [word, count] of found) {
      const list = words.get(word) ?? [];
      list.push([entry, count / (count + length)]);
      words.set(word, list);
    }
  });
  return {
    entries,
    words: Object.fromEntries([...words].sort(([a], [b]) => (a < b ? -1 : 1)).map(([word, list]) => {
      const rare = Math.log(1 + entries.length / list.length);
      return [word, list.map(([entry, weight]) => [entry, Math.round(weight * rare * (sections[entry]?.translated ? 85 : 100))])];
    })),
  };
}

/** Results as Markdown, best first. */
export function searchSite(index: SearchIndex, query: string): string {
  const asked = query.replace(/\s+/g, " ").trim().slice(0, LONGEST_QUERY);
  const scores = new Map<number, number>();
  for (const word of new Set(wordsOf(asked))) {
    for (const [entry, weight] of Object.hasOwn(index.words, word) ? index.words[word] ?? [] : []) scores.set(entry, (scores.get(entry) ?? 0) + weight);
  }
  const best = [...scores].sort(([a, x], [b, y]) => y - x || a - b).slice(0, MOST_RESULTS);
  if (!best.length) return `# Search results for: ${asked}\n\nNothing matches. Every page is listed in /llms.txt.\n`;
  return `# Search results for: ${asked}\n\n${best.map(([number, score]) => {
    const { url, title, heading, text, full } = index.entries[number]!;
    return `## ${url} (score: ${Math.floor(score / 100)}.${String(score % 100).padStart(2, "0")})\n\n**${title}${heading ? `: ${heading}` : ""}**\n\n${text}\n\nWhole page: ${full}\n`;
  }).join("\n")}`;
}

/** True when the client prefers Markdown over HTML, as coding assistants say in their Accept header. */
export function wantsMarkdown(accept: string | null | undefined): boolean {
  const weight = (type: string): number => Math.max(0, ...(accept ?? "").toLowerCase().split(",").map((part) => {
    const [name, ...rules] = part.split(";").map((piece) => piece.trim());
    if (name !== type) return 0;
    const q = rules.find((rule) => rule.startsWith("q="));
    return q ? Number(q.slice(2)) || 0 : 1;
  }));
  const markdown = weight("text/markdown");
  return markdown > 0 && markdown >= weight("text/html");
}
