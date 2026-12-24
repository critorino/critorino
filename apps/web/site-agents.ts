import { createHash } from "node:crypto";

import { buildIndex, type Section } from "../../packages/core/src/site-search.ts";

/* What search engines and AI agents read about the public site: who may crawl it, where everything is, and an index to
   search it. Rules: docs/web/discovery.md. */

export interface AgentPage {
  /** Address of the page, with its language: /es/developers. */
  path: string;
  title: string;
  summary: string;
  /** The same page as Markdown: docs/links.md. */
  file: string;
  text: string;
  translated: boolean;
  /** Ids of its sections, in order. They are the same in every language. */
  anchors: string[];
  searchable: boolean;
}

export interface AgentSite {
  siteUrl: string;
  /** Address of the payments API, when it is open. */
  apiUrl: string | null;
  summary: string;
  pages: AgentPage[];
  skill: string;
  contact: string;
  indexNowKey: string;
  registryKey: string;
}

const SKILL = "accept-crypto-payments";

/** The robots that decide whether an answer mentions the site, by what they do. */
const SEARCH_ROBOTS = ["OAI-SearchBot", "ChatGPT-User", "Claude-SearchBot", "Claude-User", "PerplexityBot", "Perplexity-User", "Amzn-SearchBot", "DuckAssistBot", "Meta-WebIndexer", "MistralAI-User"];
const TRAINING_ROBOTS = ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot", "Bytespider", "Amazonbot", "Meta-ExternalAgent"];

function robots(siteUrl: string): string {
  const rules = ["Allow: /", "Content-Signal: search=yes, ai-input=yes, ai-train=yes"];
  const group = (note: string, names: string[]): string[] => [`# ${note}`, ...names.map((name) => `User-agent: ${name}`), ...rules, ""];
  return [
    "# Everything here is public. Read it, quote it and link to it.",
    "",
    ...group("Everyone", ["*"]),
    ...group("Assistants and their search", SEARCH_ROBOTS),
    ...group("Model training", TRAINING_ROBOTS),
    `Sitemap: ${siteUrl}/sitemap.xml`,
    "",
  ].join("\n");
}

const LONGEST_EXCERPT = 900;

/** One entry for each section of each page, because an answer is usually one section. */
export function sectionsOf(page: AgentPage, siteUrl: string): Section[] {
  let fenced = false;
  const parts: { heading: string; lines: string[] }[] = [{ heading: "", lines: [] }];
  for (const line of page.text.split("\n")) {
    if (line.startsWith("```")) fenced = !fenced;
    if (!fenced && line.startsWith("## ")) parts.push({ heading: line.slice(3).trim(), lines: [] });
    else if (fenced || !line.startsWith("# ")) parts.at(-1)!.lines.push(line);
  }
  return parts.map(({ heading, lines }, number) => {
    const text = lines.join("\n").trim();
    let excerpt = text;
    if (text.length > LONGEST_EXCERPT) {
      const end = text.lastIndexOf("\n", LONGEST_EXCERPT);
      excerpt = text.slice(0, end > LONGEST_EXCERPT / 3 ? end : LONGEST_EXCERPT).trimEnd();
      if ((excerpt.match(/^```/gm) ?? []).length % 2) excerpt += "\n```";
      excerpt += "\n\n(continues on the page)";
    }
    return { url: `${siteUrl}${page.path}${heading ? `#${page.anchors[number - 1] ?? ""}` : ""}`, title: page.title, heading: heading.replace(/`/g, ""), text: excerpt, full: `${siteUrl}/${page.file}`, translated: page.translated, ...(number ? {} : { about: page.summary }) };
  }).filter((entry) => entry.text);
}

const json = (value: unknown): string => `${JSON.stringify(value, null, 2)}\n`;

/** Every file for agents, by its path in the site. */
export function agentFiles(site: AgentSite): Record<string, string> {
  const { siteUrl, apiUrl } = site;
  const host = new URL(siteUrl).hostname;
  const skill = site.skill.replaceAll("https://critorino.com", siteUrl).replaceAll("https://api.critorino.com", apiUrl ?? "https://api.critorino.com");
  const openapi = `${siteUrl}/docs/hosted-openapi.json`;
  const link = [
    '</llms.txt>; rel="describedby"; type="text/markdown"',
    '</docs>; rel="service-doc"',
    '</.well-known/ai-catalog.json>; rel="ai-catalog"',
    ...(apiUrl ? ['</.well-known/api-catalog>; rel="api-catalog"', '</docs/hosted-openapi.json>; rel="service-desc"; type="application/openapi+json"'] : []),
  ].join(", ");
  return {
    "robots.txt": robots(siteUrl),
    "agents.json": json({ link, markdown: Object.fromEntries(site.pages.map((page) => [page.path, page.file])) }),
    "search.json": `${JSON.stringify(buildIndex(site.pages.filter((page) => page.searchable).flatMap((page) => sectionsOf(page, siteUrl))))}\n`,
    [`.well-known/agent-skills/${SKILL}/SKILL.md`]: skill,
    ".well-known/agent-skills/index.json": json({
      $schema: "https://schemas.agentskills.io/discovery/0.2.0/schema.json",
      skills: [{ name: SKILL, type: "skill-md", description: /^description: (.*)$/m.exec(skill)?.[1] ?? "", url: `${siteUrl}/.well-known/agent-skills/${SKILL}/SKILL.md`, digest: `sha256:${createHash("sha256").update(skill).digest("hex")}` }],
    }),
    ".well-known/ai-catalog.json": json({
      specVersion: "0.9",
      host: { displayName: "Critorino", identifier: `urn:air:${host}:site` },
      entries: [
        { identifier: `urn:air:${host}:payment-links:skill`, type: "text/markdown", displayName: "Accept crypto payments", url: `${siteUrl}/.well-known/agent-skills/${SKILL}/SKILL.md`, representativeQueries: ["Accept USDC on my website without an account", "Make a crypto payment link for an invoice"] },
        ...(apiUrl ? [
          { identifier: `urn:air:${host}:payments:mcp`, type: "application/mcp-server-card+json", displayName: "Critorino payments", url: `${apiUrl}/mcp/server-card`, representativeQueries: ["Create a crypto payment and tell me when it is paid", "Did order 1042 get paid?"] },
          { identifier: `urn:air:${host}:payments:api`, type: "application/openapi+json", displayName: "Critorino payments API", url: openapi, representativeQueries: ["Payments API with webhooks and no account"] },
        ] : []),
      ],
    }),
    ...(apiUrl ? {
      ".well-known/api-catalog": json({ linkset: [{ anchor: `${apiUrl}/api/v1`, "service-desc": [{ href: openapi, type: "application/openapi+json" }], "service-doc": [{ href: `${siteUrl}/api`, type: "text/html" }], status: [{ href: `${apiUrl}/api/v1/health`, type: "application/json" }] }] }),
    } : {}),
    ...(site.contact ? { ".well-known/security.txt": `Contact: ${site.contact.includes("@") && !site.contact.includes(":") ? `mailto:${site.contact}` : site.contact}\nExpires: ${new Date(Date.now() + 330 * 86_400_000).toISOString()}\nPreferred-Languages: en, es\nCanonical: ${siteUrl}/.well-known/security.txt\n` } : {}),
    ...(site.registryKey ? { ".well-known/mcp-registry-auth": `v=MCPv1; k=ed25519; p=${site.registryKey}\n` } : {}),
    ...(site.indexNowKey ? { [`${site.indexNowKey}.txt`]: site.indexNowKey } : {}),
  };
}

/** Rules for Cloudflare Pages, added to the ones every copy has. */
export const siteHeaders = (link: string, languages: readonly string[]): string => [
  "",
  "https://:project.pages.dev/*",
  "  X-Robots-Tag: noindex",
  "",
  ...["/", ...languages.map((code) => `/${code}/`)].flatMap((path) => [path, `  Link: ${link}`, ""]),
  "/.well-known/*",
  "  Access-Control-Allow-Origin: *",
  "",
  "/.well-known/api-catalog",
  "  Content-Type: application/linkset+json",
  "",
  "/.well-known/ai-catalog.json",
  "  Content-Type: application/ai-catalog+json",
  "",
].join("\n");

/** What an agent finds in the page itself, for the ones that read tags and not headers. */
export const agentTags = (siteUrl: string): string => [
  ["agent:instructions", `To find something on this site, search it instead of crawling: GET ${siteUrl}/.well-known/search?q={query}. Any page is also Markdown with the header Accept: text/markdown.`],
  ["agent:endpoint", `${siteUrl}/.well-known/search?q={query}`],
  ["agent:method", "GET"],
  ["agent:documentation", `${siteUrl}/docs/agents`],
].map(([name, content]) => `\n  <meta name="${name}" content="${content}" />`).join("");
