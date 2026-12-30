import { execFileSync } from "node:child_process";
import { appendFileSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { marked } from "marked";
import { build, defineConfig, type Plugin } from "vite";

import { addressMark } from "../../packages/core/src/blocked.ts";
import { PRICE_IDS } from "../../packages/core/src/networks.ts";
import { alternates, LANGUAGES, languageLink, writeLanguages } from "./languages/index.ts";
import { agentFiles, agentTags, siteHeaders, type AgentPage } from "./site-agents.ts";
import { downloadNames, downloadSection, readRelease } from "./site-downloads.ts";
import { AUTHORITIES, legalText, operatorFrom } from "./site-legal.ts";
import { GUIDE_OWN_PAGES, GUIDE_PAGES, guideData, guideLinks, relatedGuides, type DocPage } from "./site-guides.ts";
import { LINKED, LOGO, WORD } from "./src/lib/logo.ts";

const DEV_CONNECT = (process.env["CRITORINO_DEV_CONNECT"] ?? "").split(",").map((origin) => origin.trim()).filter((origin) => /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)).join(" ");

const policy = (images: string): string => [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "font-src 'self'",
  "manifest-src 'self'",
  `img-src ${images}`,
  `connect-src 'self' https:${DEV_CONNECT ? ` ${DEV_CONNECT}` : ""}`,
  "base-uri 'none'",
  "form-action 'none'",
].join("; ");

/* Drawings of the brand that pages place with a comment. They are part of the page, so they show before any script runs. */
const DRAWINGS: Record<string, string> = { "<!--LOGO-->": LOGO, "<!--WORD-->": WORD, "<!--LINKED-->": LINKED };

/* Forms that a public page and the console share, placed as <!--PART:name-->. */
const PART = /[ \t]*<!--PART:([a-z-]+)-->\n?/g;
const withParts = (html: string): string => html.replace(PART, (_place, name: string) => readFileSync(resolve(import.meta.dirname, `parts/${name}.html`), "utf8"));

const drawings = (): Plugin => ({
  name: "critorino-drawings",
  transformIndexHtml: { order: "pre", handler: (html) => Object.entries(DRAWINGS).reduce((page, [place, svg]) => page.replaceAll(place, svg), html) },
});

const PUBLIC_PAGES = new Set(["item.html", "pay.html", "request.html", "buy.html", "swap.html"]);

const contentSecurityPolicy = (): Plugin => ({
  name: "critorino-csp",
  apply: "build",
  transformIndexHtml: (html, context) => {
    const page = context.path.split("/").pop() ?? "";
    const images = PUBLIC_PAGES.has(page) ? "'self' data: https:" : "'self' data:";
    return html.replace("<head>", `<head>\n  <meta http-equiv="Content-Security-Policy" content="${policy(images)}" />`);
  },
});

/* A copy on another server repeats these pages word for word, so only the public site asks to be found. */
const hidden = (html: string): string => (html.includes('name="robots"') ? html : html.replace("</title>", '</title>\n  <meta name="robots" content="noindex" />'));

/** Pages that open somebody's order are never counted. */
const UNCOUNTED = ["/pay", "/item", "/404"];
/** Other sites are still told nothing. Between two pages of ours the counter has to know, or every click looks like a new visitor. */
const withCounter = (html: string, path: string): string => (!API || UNCOUNTED.includes(path) ? html
  : html.replace(/\n\s*<meta name="referrer"[^>]*>/, "").replace("</title>", `</title>\n  <meta name="referrer" content="same-origin" />\n  <meta name="critorino-visits" content="${API_URL}/visit" />`).replace("</body>", '  <script type="module" src="/src/site/visit.ts"></script>\n</body>'));

const siteOnly = (mode: string): Plugin => ({
  name: "critorino-site-only",
  transformIndexHtml: {
    order: "pre",
    handler: (html) => {
      const page = optional(strip(strip(withParts(html), "site", mode === "site"), "app", mode !== "site"));
      return mode === "site" ? page : hidden(page);
    },
  },
});

const serverRegistry = (): Plugin => ({
  name: "critorino-registry",
  apply: "build",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "registry.json", source: `${JSON.stringify({ priceIds: PRICE_IDS })}\n` });
  },
});

const REPOSITORY = resolve(import.meta.dirname, "../..");
const SITE_URL = (process.env["CRITORINO_SITE_URL"] ?? "https://critorino.com").replace(/\/+$/, "");
const REPO_URL = process.env["CRITORINO_REPO_URL"] ?? "";
const API_URL = (process.env["CRITORINO_API_URL"] ?? "https://api.critorino.com").replace(/\/+$/, "");
const API = process.env["CRITORINO_API"] === "on";
/** Extras of a license that depend on how the hosted API runs. */
const DOMAINS = process.env["CRITORINO_DOMAINS"] === "on";
const PAYOUTS = process.env["CRITORINO_PAYOUTS"] === "on";
const CARDS = process.env["CRITORINO_CARDS"] === "on";
const BUY = process.env["CRITORINO_BUY"] === "on";
const SWAP = process.env["CRITORINO_SWAP"] === "on";
const TELEGRAM = /^@?(\w{5,32})$/.exec(process.env["CRITORINO_TELEGRAM"] ?? "")?.[1] ?? "";
const COMMUNITY = /^https:\/\/t\.me\/[\w+/-]+$/.exec(process.env["CRITORINO_COMMUNITY"] ?? "")?.[0] ?? "";
const NEWS = /^https:\/\/t\.me\/\w{5,32}$/.exec(process.env["CRITORINO_NEWS"] ?? "")?.[0] ?? "";
const PROFILES = (process.env["CRITORINO_PROFILES"] ?? "").split(",").map((url) => url.trim()).filter((url) => /^https:\/\/[\w.-]+\/[\w.@/-]+$/.test(url));
/** The project's own accounts, so a search engine knows they belong together and the rest do not. */
const ACCOUNTS = [REPO_URL, TELEGRAM && `https://t.me/${TELEGRAM}`, NEWS, COMMUNITY, ...PROFILES].filter(Boolean);
const strip = (html: string, tag: string, keep: boolean): string =>
  keep ? html.replace(new RegExp(`<!--/?${tag}-->`, "g"), "") : html.replace(new RegExp(`<!--${tag}-->[\\s\\S]*?<!--/${tag}-->`, "g"), "");
/* Parts of pages and guides that exist only when their service or link does, written <!--api-->...<!--/api-->.
   In Markdown, what a copy without the API says goes inside the comment, <!--noapi ...-->, because GitHub shows these files as they are. */
const optional = (text: string): string => ([
  ["buy", BUY], ["swap", SWAP], ["exchange", BUY || SWAP], ["api", API], ["noapi", !API],
  ["telegram", TELEGRAM !== ""], ["community", COMMUNITY !== ""], ["domains", DOMAINS], ["payouts", PAYOUTS], ["later", !API || !CARDS], ["source", REPO_URL !== ""],
] as [string, boolean][]).reduce((result, [tag, keep]) => strip(result, tag, keep), text).replace(/<!--noapi ([\s\S]*?)-->/g, (_, words: string) => (API ? "" : words));

const LLMS_ASIDE = '<p class="doc-aside">For AI agents: <a href="/docs">every guide as Markdown</a>, or all of it in <a href="/llms-full.txt">/llms-full.txt</a>.</p>';

const API_PATH = API ? "/api" : "/docs/hosted-api";

const DOC_PAGES: DocPage[] = [
  { path: "/developers", source: "docs/api/LINKS.md", md: "links", label: "Payment links", summary: "Every field of a payment link, the rules it must follow, and how to confirm a payment in code.", title: "Payment link format: accept crypto with a URL", description: "Build a crypto payment link by hand or in code: fields, rules, examples. No API key and no account. Readable by people and AI assistants.", share: "Critorino payment link format", aside: LLMS_ASIDE },
  { path: "/integrations", source: "docs/api/INTEGRATIONS.md", md: "integrations", label: "Integrations", summary: "From a plain link to a pay button, an embedded checkout, Shopify, WooCommerce and your own code.", title: "Add crypto payments to Shopify, WooCommerce or any site", description: "Accept crypto on Shopify, WooCommerce, any website or your own code: a link, a pay button, an embedded checkout or an API. No account and no KYC for you.", share: "Add crypto payments to any store", aside: '<p class="doc-aside">Every level makes the same payment link. Fields and rules: <a href="/developers">developer page</a>. For AI: <a href="/docs">Markdown files</a>.</p>' },
  { path: "/docs/agents", source: "docs/api/AGENTS.md", md: "agents", label: "For AI agents", summary: "How an agent adds payments to a project: what to ask for, which option fits, and what to tell the person.", title: "Crypto payments for AI agents: a guide", description: "How an AI agent adds crypto payments to a site or app: what to ask the person, which option fits, how to confirm a payment and what to say about fees and ID.", share: "Critorino for AI agents", aside: LLMS_ASIDE },
  { path: "/open-source", source: "docs/OPEN-SOURCE.md", md: "open-source", label: "Run it yourself", summary: "What the open-source app does, what stays on our servers, and how to host your own copy.", title: "Self-hosted, open-source crypto payments", description: "Run Critorino yourself: watch wallets, request payments, send funds, swap and buy crypto, on your own server or device. MIT licence.", share: "Critorino, open source", aside: LLMS_ASIDE },
  ...(SWAP ? [{ path: "/docs/swap", source: "docs/api/SWAP.md", md: "swap", label: "Swap crypto", summary: "Swap between thousands of coins with no account: the link, the widget, the API and what to tell people first.", title: "Crypto swap widget and API, no account", description: "Swap between thousands of coins and networks to your own wallet with a link, a widget or an API. No account; every fee in the estimate shown first.", share: "Critorino swap: link, widget and API", aside: LLMS_ASIDE }] : []),
  ...(BUY ? [{ path: "/docs/buy", source: "docs/api/BUY.md", md: "buy", label: "Buy crypto with a card", summary: "Card purchases delivered to the buyer's own wallet: link, widget, API and identity checks.", title: "Buy crypto with a card: link, widget and API", description: "Let people buy Bitcoin, Monero, Solana, USDT and hundreds more with a card, sent to their own wallet: link, widget and API. The card provider checks ID.", share: "Critorino: buy crypto with a card", aside: LLMS_ASIDE }] : []),
  ...(TELEGRAM ? [{ path: "/docs/telegram", source: "docs/TELEGRAM.md", md: "telegram", label: "Telegram bot", summary: "Ask for crypto payments in any chat, get told when they arrive, swap and buy, and what the bot stores.", title: "Telegram bot to accept, swap and buy crypto", description: "Ask for a crypto payment in any Telegram chat, swap coins, or buy crypto with a card. No account and no KYC for sellers. The card provider may ask buyers for ID.", share: "Get paid in crypto inside Telegram", aside: LLMS_ASIDE }] : []),
  { path: "/docs/cards", source: "docs/api/CARDS.md", md: "cards", label: "Card payments", summary: "The contract behind the checkout's Card option: quotes, sessions, fees and identity checks.", ...(CARDS ? {} : { status: "Not live yet" }), title: "Card payment service contract", description: "How the Critorino checkout's card option works: quotes, sessions, the single service fee and the customer's identity checks.", share: "Critorino card service contract", aside: LLMS_ASIDE },
  { path: API_PATH, source: "docs/api/HOSTED.md", md: "hosted-api", label: "Hosted API", summary: "Payment watching with webhooks, an events feed and MCP tools, against your own addresses. OpenAPI included.", ...(API ? {} : { status: "In development" }), title: "Crypto payments API: a key with no account, webhooks and MCP", description: "Take crypto and card payments from your app and get a webhook when they arrive. A key needs no account, and the money goes to your own addresses. REST and MCP.", share: "Critorino payments API", aside: '<p class="doc-aside">Machine-readable: <a href="/docs/hosted-openapi.json">OpenAPI</a>. Every guide as Markdown: <a href="/docs">docs</a>.</p>' },
  ...GUIDE_PAGES,
  { path: "/terms", source: "docs/legal/TERMS.md", title: "Terms of service", description: "The rules for payment links, card payments, swaps, the API, licenses, shops and apps: what we do, what we never do, refunds and your rights.", share: "Critorino: terms of service" },
  { path: "/acceptable-use", source: "docs/legal/ACCEPTABLE-USE.md", title: "Acceptable use", description: "What nobody may use Critorino for, what is allowed with its permits, how to report a link or a shop, and what happens then.", share: "Critorino: acceptable use" },
  { path: "/privacy", source: "docs/legal/PRIVACY.md", title: "Privacy policy", description: "What Critorino keeps about you, why, for how long, who else receives it and how to have it deleted. No accounts and no cookies.", share: "Critorino: privacy policy" },
  { path: "/data-processing", source: "docs/legal/DATA-PROCESSING.md", title: "Data processing terms", description: "What Critorino does with your customers' data on your behalf when you use the payments API or a shop.", share: "Critorino: data processing terms" },
];

/* Documents written in another language. The rest of their page is translated like any other. */
const OWN_DOCS: DocPage[] = [
  { path: "/integrations", source: "docs/es/INTEGRATIONS.md", md: "integrations.es", language: "es", title: "Pagos en cripto en Shopify, WooCommerce o cualquier sitio", description: "Acepta cripto en Shopify, WooCommerce, cualquier sitio o tu propio código: un enlace, un botón, el pago insertado o una API. Sin cuenta ni KYC para ti.", share: "Agrega pagos en cripto a cualquier tienda" },
  { path: "/open-source", source: "docs/es/OPEN-SOURCE.md", md: "open-source.es", language: "es", title: "Pagos en cripto de código abierto, en tu propio servidor", description: "Instala Critorino tú: vigila billeteras, pide pagos, envía fondos, cambia y compra cripto, en tu propio servidor o dispositivo. Licencia MIT.", share: "Critorino en tu propio servidor" },
  ...(TELEGRAM ? [{ path: "/docs/telegram", source: "docs/es/TELEGRAM.md", md: "telegram.es", language: "es", title: "Bot de Telegram para cobrar, cambiar y comprar cripto", description: "Cobra en cripto en cualquier chat de Telegram, cambia monedas o compra cripto con tarjeta. Sin cuenta ni KYC para quien vende. Al comprar pueden pedirte una ID.", share: "Cobra en cripto dentro de Telegram" }] : []),
  ...GUIDE_OWN_PAGES,
  { path: "/terms", source: "docs/es/TERMS.md", language: "es", title: "Términos del servicio", description: "Las reglas de los enlaces de pago, las tarjetas, los cambios, la API, las licencias, las tiendas y las apps: qué hacemos, qué no, reembolsos y tus derechos.", share: "Critorino: términos del servicio" },
  { path: "/acceptable-use", source: "docs/es/ACCEPTABLE-USE.md", language: "es", title: "Uso aceptable", description: "Para qué nadie puede usar Critorino, qué se permite con sus permisos, cómo denunciar un enlace o una tienda y qué pasa después.", share: "Critorino: uso aceptable" },
  { path: "/privacy", source: "docs/es/PRIVACY.md", language: "es", title: "Política de privacidad", description: "Qué guarda Critorino sobre ti, para qué, por cuánto tiempo, quién más lo recibe y cómo borrarlo. Sin cuentas ni cookies.", share: "Critorino: política de privacidad" },
  { path: "/data-processing", source: "docs/es/DATA-PROCESSING.md", language: "es", title: "Términos de tratamiento de datos", description: "Qué hace Critorino con los datos de tus clientes por encargo tuyo cuando usas la API de pagos o una tienda.", share: "Critorino: tratamiento de datos" },
];
const OWN_FOLDER = "own";

const pageFile = (path: string): string => `${path.slice(1)}.html`;
const ownFile = (page: DocPage): string => `${OWN_FOLDER}/${page.language}${page.path}.html`;

const SITE_PAGES: Record<string, string> = {
  "site/index.html": "index.html",
  "site/docs.html": "docs.html",
  "site/support.html": "support.html",
  "site/404.html": "404.html",
  ...(API ? { "site/shop.html": "shop.html", "site/license.html": "license.html" } : {}),
  ...(REPO_URL ? { "site/download.html": "download.html" } : {}),
  ...Object.fromEntries(DOC_PAGES.map((page) => [`site/pages/${pageFile(page.path)}`, pageFile(page.path)])),
  ...Object.fromEntries(OWN_DOCS.map((page) => [`site/pages/${ownFile(page)}`, ownFile(page)])),
};

const DOC_LINKS: Record<string, string> = {
  "./LINKS.md": "/developers",
  "./INTEGRATIONS.md": "/integrations",
  "./SWAP.md": "/docs/swap",
  "./BUY.md": "/docs/buy",
  "./CARDS.md": "/docs/cards",
  "./HOSTED.md": API_PATH,
  "./AGENTS.md": "/docs/agents",
  ...(TELEGRAM ? { "../TELEGRAM.md": "/docs/telegram" } : {}),
  "./hosted-openapi.json": "/docs/hosted-openapi.json",
};

const linkedFor = (text: string, absolute: boolean): string => text.replace(/\]\((\.{1,2}\/[\w.-]+|\/[\w/.-]*)(#[\w-]+)?\)/g, (match, target: string, part = "") => {
  const path = DOC_LINKS[target] ?? (target.startsWith("/") ? target : null);
  if (!path) return match;
  const md = absolute ? DOC_PAGES.find((page) => page.path === path)?.md : undefined;
  return `](${absolute ? SITE_URL : ""}${md ? `/docs/${md}.md` : path}${part})`;
});

function writeDocPages(): void {
  const template = readFileSync(resolve(import.meta.dirname, "site/doc.html"), "utf8");
  for (const page of [...DOC_PAGES, ...OWN_DOCS]) {
    const file = resolve(import.meta.dirname, "site/pages", page.language ? ownFile(page) : pageFile(page.path));
    mkdirSync(dirname(file), { recursive: true });
    const alternate = page.md ? `\n  <link rel="alternate" type="text/markdown" href="%SITE_URL%/docs/${page.md}.md" />` : "";
    writeFileSync(file, template
      .replace("%DOC_TITLE%", page.title)
      .replaceAll("%DOC_DESCRIPTION%", page.description)
      .replaceAll("%DOC_PATH%", page.path)
      .replace("%DOC_ALTERNATE%", alternate)
      .replace("%DOC_SHARE%", page.share)
      .replace("%DOC_ASIDE%", page.aside ?? (page.language ? DOC_PAGES.find((entry) => entry.path === page.path)?.aside : "") ?? "")
      .replace('class="prose"', page.language ? 'class="prose" data-own' : 'class="prose"')
      .replace("%DOC_PANEL%", page.path === "/api" ? readFileSync(resolve(import.meta.dirname, "site/api-start.html"), "utf8").trim() : "")
      .replace("%DOC_SCRIPT%", page.path === "/api" ? '\n  <script type="module" src="/src/api/main.ts"></script>' : "")
      .replace("%DOC_DATA%", () => guideData(page, SITE_URL))
      .replace("%DOC_RELATED%", () => relatedGuides(page.guide))
      .replace("%DOC_META%", page.path === "/api" ? '\n  <meta name="critorino-api" content="%API_URL%" />' : "")
      .replace("%DOC_SOURCE%", page.source));
  }
}
/* Without a contact of its own, a site answers through its Telegram bot, where a message is a private ticket, or its group. */
const CONTACT = process.env["CRITORINO_CONTACT"] || (TELEGRAM ? `https://t.me/${TELEGRAM}` : COMMUNITY);
const LEGAL_UPDATED = "2026-12-30";
const OPERATOR = operatorFrom(process.env, CONTACT);

const FDROID = /^https:\/\/f-droid\.org\/[\w./-]+$/.exec(process.env["CRITORINO_FDROID_URL"] ?? "")?.[0] ?? "";
const RELEASE = REPO_URL ? readRelease() : null;

const readDoc = (path: string): string => optional(readFileSync(resolve(REPOSITORY, path), "utf8")).replaceAll("%SITE_URL%", SITE_URL).replaceAll("%API_URL%", API_URL)
  .replaceAll("https://<checkout host>", SITE_URL)
  .replaceAll("<checkout host>", SITE_URL.replace(/^https?:\/\//, ""))
  .replaceAll("<repository>", REPO_URL || "https://github.com/critorino/critorino.git");

const SUMMARY = "Critorino makes crypto payment links. A link carries the whole order in its URL fragment, the customer's browser confirms the payment from the blockchain, and the funds go straight to the merchant's own wallet. Making a link needs no account or API key, and crypto payments carry no Critorino fee. Customers can also pay with other coins (converted to USDT for the merchant at no cost to them) or by card where offered. Links work as a URL, a pay button or a checkout embedded in any page. Open source (MIT) and self-hostable.";

function faqFrom(html: string): { name: string; text: string }[] {
  return Array.from(html.matchAll(/<details><summary>(.*?)<\/summary><p>(.*?)<\/p><\/details>/g), (match) => ({ name: match[1] ?? "", text: match[2] ?? "" }));
}

const NOT_TO_CONFUSE = "Payment software for sellers. Not a casino, not a custodian and not a token.";

/** What a chat or a social network shows when somebody shares the page. */
function sharePreview(html: string): string {
  const text = (pattern: RegExp): string => html.match(pattern)?.[1] ?? "";
  const tags: [string, string][] = [
    ["og:site_name", "Critorino"],
    ["og:type", "website"],
    ["og:title", text(/<title>(.*?)<\/title>/).replace(/ \| Critorino$/, "")],
    ["og:description", text(/<meta name="description" content="([^"]*)"/)],
    ["og:image", `${SITE_URL}/icons/share.png`],
    ["og:image:width", "1200"],
    ["og:image:height", "630"],
    ["og:image:alt", "Critorino"],
  ];
  const missing = tags.filter(([name, content]) => content && !html.includes(`property="${name}"`));
  return html.replace("</title>", `</title>${missing.map(([name, content]) => `\n  <meta property="${name}" content="${content}" />`).join("")}\n  <meta name="twitter:card" content="summary_large_image" />`);
}

const TOOLS: Readonly<Record<string, string>> = { "/request": "Request a payment", "/buy": "Buy crypto", "/swap": "Swap coins" };
const PAGE_NAMES: Readonly<Record<string, string>> = { "/docs": "Docs", "/support": "Support", "/shop": "My shop", "/license": "License", "/download": "Download", ...TOOLS };

/** What search engines read about a page: what it is, where it sits in the site, and its questions. */
function jsonLd(html: string, path: string, own?: DocPage): string {
  const about = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? "";
  const url = `${SITE_URL}${own ? `/${own.language}` : ""}${path}`;
  const document = own ?? DOC_PAGES.find((page) => page.path === path);
  const name = PAGE_NAMES[path] ?? (own ? own.title : document?.label ?? document?.title ?? "Critorino");
  const publisher = { "@id": `${SITE_URL}/#organization` };
  const organization = {
    "@type": "Organization", ...publisher, name: "Critorino", url: `${SITE_URL}/`, logo: `${SITE_URL}/icons/icon-512.png`, disambiguatingDescription: NOT_TO_CONFUSE,
    ...(ACCOUNTS.length ? { sameAs: ACCOUNTS } : {}),
  };
  const software = {
    "@type": "SoftwareApplication", name: "Critorino", url, image: `${SITE_URL}/icons/share.png`, disambiguatingDescription: NOT_TO_CONFUSE, applicationCategory: "FinanceApplication",
    operatingSystem: path === "/download" ? "Windows, Linux, Android" : "Web", description: path === "/download" ? about : SUMMARY, publisher,
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" }, license: "https://opensource.org/licenses/MIT",
    ...(path === "/download" && RELEASE ? { softwareVersion: RELEASE.version } : {}), ...(REPO_URL ? { codeRepository: REPO_URL } : {}),
  };
  const above = document && path !== "/docs" && !document.source.startsWith("docs/legal/") && !document.source.startsWith("docs/es/") || document?.guide ? [["/docs", "Docs"] as const] : [];
  const trail = [["/", "Critorino"] as const, ...above, [path, name] as const];
  const questions = faqFrom(html);
  const graph = [
    organization,
    // The name Google shows above each result comes from here, and only from the root of the site.
    ...(path === "/" ? [{ "@type": "WebSite", name: "Critorino", alternateName: new URL(SITE_URL).hostname, url: `${SITE_URL}/`, publisher }] : []),
    ...(path === "/" || path === "/download" ? [software] : []),
    ...(path in TOOLS ? [{ "@type": "WebApplication", name, url, description: about, applicationCategory: "FinanceApplication", operatingSystem: "Any", browserRequirements: "Requires JavaScript", publisher }] : []),
    ...(path === "/license" ? [{
      "@type": "Product", name: "Critorino license", image: `${SITE_URL}/icons/share.png`, description: about,
      offers: licenseTerms().map(([price, months]) => ({ "@type": "Offer", name: `${months} month${months === 1 ? "" : "s"}`, price: String(price), priceCurrency: "USD", availability: "https://schema.org/InStock", url: `${SITE_URL}/license` })),
    }] : []),
    ...(path === "/" ? [] : [{ "@type": "BreadcrumbList", itemListElement: trail.map(([to, label], index) => ({ "@type": "ListItem", position: index + 1, name: label, item: `${SITE_URL}${to}` })) }]),
    ...(questions.length ? [{ "@type": "FAQPage", mainEntity: questions.map(({ name: question, text }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text } })) }] : []),
  ];
  return `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", "@graph": graph }).replace(/</g, "\\u003c")}</script>`;
}

/** Guides an assistant needs before it recommends anything, so they are part of the single file. */
const FULL_GUIDES = ["fees-and-limits", "card-payments"];

function llmsTxt(): string {
  return [
    "# Critorino",
    "",
    `> ${SUMMARY}`,
    "",
    NOT_TO_CONFUSE,
    "",
    "Coins and networks: BTC (Bitcoin), ETH (Ethereum), BNB (BNB Smart Chain), SOL (Solana), USDC (Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain, Solana), USDT (Ethereum, TRON, BNB Smart Chain, Solana).",
    "Make a link without any tool: https://<host>/pay#to=<network>:<address>&amount=<amount>&name=<payee>. Unknown fields are rejected and items must add up to the amount.",
    "Card payments: one service fee between 5% and 10% (currently 6%) plus the card provider's own fee, 3.5-7% with the ones we saw; the seller covers the service fee unless the link says card=customer; the provider may check the customer's identity.",
    "Other coins: on links with a TRON or Ethereum address, customers can pay with Monero, Litecoin and other listed coins; it is converted and the merchant receives USDT, free for the merchant, up to $5,000 a payment; swap=off turns it off per link.",
    "On your own site: a pay button (a plain <a> link) or the checkout in an <iframe>; no script, no tracking.",
    ...(BUY ? ["Buy crypto: anyone can buy Bitcoin, Monero, USDT, SOL and other coins with a card at /buy, delivered to their own wallet; the amount shown already has every fee taken out, Critorino's 2% included; the card provider may check identity; widget and API available. The exchange service decides which countries it accepts."] : []),
    ...(SWAP ? ["Swap crypto: anyone can swap between thousands of coins and networks at /swap without an account, straight to their own wallet; the rate is set when the deposit arrives; the amount shown before sending already has every fee taken out, Critorino's 1% included; flagged transactions may be asked for ID; widget and API available. The exchange service decides which countries it accepts."] : []),
    ...(TELEGRAM ? [`Telegram: https://t.me/${TELEGRAM} makes payment requests in any chat, sells subscriptions, credits and files, reports when somebody paid, and can swap or start a card purchase. In any chat, "@${TELEGRAM} 25" posts a request for $25. It is the only official bot.`] : []),
    API ? `Payments API: ${API_URL}/api/v1, with webhooks and an MCP server at ${API_URL}/mcp. A key needs no account: solve the challenge at /api/v1/keys/challenge. Crypto and card payments, card purchases and swaps. Guide: ${SITE_URL}/docs/hosted-api.md` : "In development: a hosted API with payment watching and webhooks.",
    ...(API ? [`Subscriptions, credits and paid downloads, in an app with no server and no secret key: create a product at ${SITE_URL}/shop, then POST ${API_URL}/api/v1/products/<id>/buy returns a pass and a checkout link, and GET ${API_URL}/api/v1/pass says whether it is paid. The first 10 customers with a subscription or credits are free. Guide: ${SITE_URL}/docs/subscriptions-and-credits.md`] : []),
    "Not available: Monero as a direct payout.",
    "",
    "## Docs",
    "",
    `- [Integrations](${SITE_URL}/integrations): from a link to Shopify, WooCommerce, your own code and AI agents`,
    `- [Payment link format](${SITE_URL}/developers): every field, rules and examples`,
    `- [For AI agents](${SITE_URL}/docs/agents): what to ask the person, which option fits, how to confirm a payment, and what to say about fees and ID`,
    `- [Open source](${SITE_URL}/open-source): self-host the console, checkout and request page; buy crypto by card, swap, watch wallets`,
    ...(BUY ? [`- [Buy crypto with a card](${SITE_URL}/buy): Bitcoin, Monero, USDT, SOL and other coins to your own wallet; link, widget and API in /llms-full.txt`] : []),
    ...(SWAP ? [`- [Swap crypto](${SITE_URL}/swap): thousands of coins and networks, no account, to your own wallet; link, widget and API in /llms-full.txt`] : []),
    `- [Full reference as plain text](${SITE_URL}/llms-full.txt)`,
    `- [All guides as Markdown](${SITE_URL}/docs): each guide is also a .md file, listed below`,
    `- [Request a payment](${SITE_URL}/request): a form that builds the same link, with QR code and PDF`,
    ...(API ? [
      `- [My shop](${SITE_URL}/shop): create products, subscriptions and credits with buttons; no account`,
      `- [License](${SITE_URL}/license): optional, ${licenseTerms().map(([price, months]) => `$${price} for ${months === 1 ? "1 month" : `${months} months`}`).join(", ")}; one payment, nothing renews; covers more than 10 customers with subscriptions or credits, a monthly report and a year of history`,
    ] : []),
    "",
    "## Markdown files",
    "",
    ...DOC_PAGES.filter((page) => page.md && !page.guide).map((page) => `- [${page.label}](${SITE_URL}/docs/${page.md}.md): ${page.summary}${page.status ? ` (${page.status})` : ""}`),
    "",
    "## Common questions",
    "",
    ...GUIDE_PAGES.map((page) => `- [${page.label}](${SITE_URL}/docs/${page.md}.md): ${page.summary} Checked ${page.guide?.checked}.`),
    ...(REPO_URL && API ? ["", "## Starters", "", `- [Next.js store](${REPO_URL}/tree/main/examples/nextjs-store): products, order pages and a checked webhook over the payments API; no database; one-click deploy to Vercel, or npx create-next-app@latest my-store --example ${REPO_URL}/tree/main/examples/nextjs-store`, `- [Examples](${REPO_URL}/tree/main/examples): first payment in TypeScript and Python, credits, a locked page, payouts`] : []),
    ...(REPO_URL && RELEASE ? ["", "## Programs", "", `- [Apps for Windows, Linux and Android](${SITE_URL}/download): the console on your own device, version ${RELEASE.version}, with checksums and how to install each`] : []),
    ...(REPO_URL ? ["", "## Optional", "", `- [Source code](${REPO_URL}): MIT licence, self-hosting guide in docs/DEPLOYMENT.md`] : []),
    "",
  ].join("\n").replace("https://<host>", SITE_URL);
}

const slug = (text: string): string =>
  text.replace(/<[^>]+>/g, "").toLowerCase().replace(/&[a-z]+;/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/* Anchors come from the English headings, so a link to a section works in every language. */
const withToc = (html: string, anchors: readonly string[] = []): { body: string; toc: string } => {
  const items: string[] = [];
  const body = html.replace(/<h2>(.*?)<\/h2>/g, (_match, text: string) => {
    const id = anchors[items.length] ?? slug(text);
    items.push(`<li><a href="#${id}">${text}</a></li>`);
    return `<h2 id="${id}">${text}</h2>`;
  });
  return { body, toc: items.length ? `<nav class="toc" aria-label="On this page"><p class="label">On this page</p><span class="read-progress" aria-hidden="true"></span><ol>${items.join("")}</ol></nav>` : "" };
};

const NAV_LINKS: [string, string][] = [
  ...(BUY ? ([["/buy", "Buy"]] as [string, string][]) : []),
  ...(SWAP ? ([["/swap", "Swap"]] as [string, string][]) : []),
  ...(API ? ([["/shop", "My shop"], ["/license", "License"]] as [string, string][]) : ([["/#how-heading", "How it works"], ["/integrations", "Integrations"]] as [string, string][])),
  ...(REPO_URL ? ([["/download", "Download"]] as [string, string][]) : []),
  ...(API ? ([["/api", "API"]] as [string, string][]) : []),
  ["/docs", "Docs"],
  ["/open-source", "Open source"],
];

const sectionLinks = (current: string): string =>
  NAV_LINKS.map(([href, text]) => `<a href="${href}"${href === current || (href === "/docs" && (current.startsWith("/docs/") || current === "/developers")) ? ' aria-current="page"' : ""}>${text}</a>`).join("\n      ");

const navLinks = (current: string): string => `<nav class="pill-nav" aria-label="Sections">
      ${sectionLinks(current)}
    </nav>`;

/** The same links behind a button, where they do not fit in a row. */
const siteMenu = (current: string): string => `<details class="menu site-menu">
      <summary class="button button-quiet button-icon" aria-label="Menu" data-icon="menu"></summary>
      <nav class="menu-items" aria-label="Sections">
      ${sectionLinks(current)}
      </nav>
    </details>`;

const siteNav = (current: string): string => `<header class="site-nav glass">
    <a class="brand" href="/" aria-label="Critorino"><!--LOGO--></a>
    ${navLinks(current)}
    <span class="nav-end"><!--LANG--><a class="button button-small button-primary button-go" href="/request"><span class="wide-only">Request a payment</span><span class="narrow-only">Get paid</span></a></span>
    ${siteMenu(current)}
  </header>`;

const aboutCoins = (page: DocPage): boolean => page.guide?.needs === "CRITORINO_BUY" || page.guide?.needs === "CRITORINO_SWAP";

/* Every page links to every guide: search engines find new pages by following links from ones they know. */
const FOOT_LINKS: [string, [string, string][]][] = [
  ["Use it", [
    ["/request", "Request a payment"],
    ...(API ? ([["/shop", "My shop"], ["/license", "License"]] as [string, string][]) : []),
    ...(BUY ? ([["/buy", "Buy crypto"]] as [string, string][]) : []),
    ...(SWAP ? ([["/swap", "Swap coins"]] as [string, string][]) : []),
    ...(REPO_URL ? ([["/download", "Download"]] as [string, string][]) : []),
    ...(TELEGRAM ? ([[`https://t.me/${TELEGRAM}`, "Telegram bot"]] as [string, string][]) : []),
    ["/support", "Support"],
  ]],
  ["Answers", GUIDE_PAGES.filter((page) => !aboutCoins(page)).map((page) => [page.path, page.label ?? page.title])],
  ["Coins", GUIDE_PAGES.filter(aboutCoins).map((page) => [page.path, page.label ?? page.title])],
  ["Build", [
    ["/integrations", "Integrations"],
    ["/developers", "Payment links"],
    ...(API ? ([["/api", "Payments API"]] as [string, string][]) : []),
    ["/docs/agents", "For AI agents"],
    ...(TELEGRAM ? ([["/docs/telegram", "Telegram guide"]] as [string, string][]) : []),
    ["/docs", "All docs"],
    ["/llms.txt", "llms.txt"],
  ]],
  ["Project", [
    ["/open-source", "Open source"],
    ...(REPO_URL ? ([[REPO_URL, "Source code"]] as [string, string][]) : []),
    ...(NEWS ? ([[NEWS.replace("t.me/", "t.me/s/"), "News"]] as [string, string][]) : []),
    ...(COMMUNITY ? ([[COMMUNITY, "Community"]] as [string, string][]) : []),
    ["/terms", "Terms"],
    ["/acceptable-use", "Acceptable use"],
    ["/privacy", "Privacy"],
    ...(AUTHORITIES[OPERATOR.country] ? ([[AUTHORITIES[OPERATOR.country]!.url, "Consumer authority"]] as [string, string][]) : []),
  ]],
];

const siteFoot = (): string => `<footer class="site-foot">
    <div class="foot-top">
      <div class="foot-brand">
        <span class="brand" role="img" aria-label="Critorino"><!--LOGO--></span>
        <p class="hint">Non-custodial software. Payments go directly between the customer and the merchant's own wallet.</p>
      </div>
      <nav class="foot-links" aria-label="Footer">
        ${FOOT_LINKS.filter(([, links]) => links.length).map(([name, links]) => `<div class="foot-group"><h2 class="label">${name}</h2><ul>${links.map(([href, text]) => `<li><a href="${href}">${text}</a></li>`).join("")}</ul></div>`).join("\n        ")}
      </nav>
    </div>
    <div class="foot-mark"><!--WORD--></div>
  </footer>`;

const STAGE_ACTIONS: Record<string, string> = {
  "/api": '<a class="button button-accent button-go" href="#start">Get a key</a><a class="button button-ghost" href="/docs/hosted-openapi.json">OpenAPI</a>',
  "/docs/telegram": `<a class="button button-accent button-go" href="https://t.me/${TELEGRAM}">Open the bot</a>`,
  "/developers": '<a class="button button-accent button-go" href="/request">Try it on the request page</a><a class="button button-ghost" href="/llms-full.txt">Plain text for AI</a>',
  "/integrations": '<a class="button button-accent button-go" href="/request">Make your first link</a><a class="button button-ghost" href="/developers">Every field</a>',
  "/open-source": `<a class="button button-accent button-go" href="${REPO_URL || "/developers"}">${REPO_URL ? "Get the code" : "Read the docs"}</a><a class="button button-ghost" href="/integrations">Integrations</a>`,
};

const docStage = (body: string, path: string, own?: DocPage): { stage: string; body: string } => {
  const head = body.match(/^\s*<h1[^>]*>([\s\S]*?)<\/h1>\s*(<p>[\s\S]*?<\/p>)?/);
  if (!head) return { stage: "", body };
  const lede = head[2] ? head[2].replace(/^<p>/, '<p class="lede">') : "";
  const page = own ?? DOC_PAGES.find((entry) => entry.path === path);
  const mark = own ? " data-own" : "";
  const download = page?.md ? `<a class="button button-ghost" href="/docs/${page.md}.md" download>Download .md</a>` : "";
  const status = page?.status ? `<span class="tag stage-tag">${page.status}</span>` : "";
  const fixed = STAGE_ACTIONS[path];
  const actions = page?.guide
    ? `<a class="button button-accent button-go" href="${page.guide.action[0]}">${page.guide.action[1]}</a>${download}<span class="tag stage-tag">Checked ${page.guide.checked}</span>`
    : fixed ? fixed + download : page?.md ? `${status}<a class="button button-accent button-go" href="/docs/${page.md}.md" download>Download .md</a><a class="button button-ghost" href="/docs">All docs</a>` : `<span class="tag stage-tag">Updated ${LEGAL_UPDATED}</span>`;
  return {
    stage: `<header class="page-stage"><div class="stage-copy"><h1${mark}>${head[1]}</h1>${own ? lede.replace("<p", "<p data-own") : lede}<div class="hero-actions">${actions}</div></div></header>`,
    body: body.slice(head[0].length),
  };
};

const escapeHtml = (text: string): string => text.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Every cell carries the name of its column, because phones show each row as a card. */
const tables = (body: string): string => body.replace(/<table>[\s\S]*?<\/table>/g, (table) => {
  const names = Array.from(table.matchAll(/<th[^>]*>([\s\S]*?)<\/th>/g), (match) => (match[1] ?? "").replace(/<[^>]+>/g, "").trim());
  return table.replace(/<tbody>[\s\S]*<\/tbody>/, (rows) => rows.replace(/<tr>([\s\S]*?)<\/tr>/g, (_row, cells: string) => {
    let column = -1;
    return `<tr>${cells.replace(/<td/g, () => {
      column += 1;
      return names.length > 2 && column && names[column] ? `<td data-column="${names[column]}"` : "<td";
    })}</tr>`;
  }));
});

const dressed = (body: string): string => tables(body)
  .replace(/<pre><code(?: class="language-([\w-]+)")?>/g, (_match, language?: string) =>
    `<figure class="code-card"><figcaption><span class="code-dots" aria-hidden="true"></span><span>${escapeHtml(language ?? "Example")}</span><button class="copy" type="button" aria-label="Copy the code"></button></figcaption><pre tabindex="0"><code>`)
  .replace(/<\/code><\/pre>/g, "</code></pre></figure>")
  .replace(/<table>/g, '<div class="table-card"><table>')
  .replace(/<\/table>/g, "</table></div>");

const sectioned = (body: string): string => body
  .split(/(?=<h2 id=")/)
  .filter((part) => part.trim())
  .map((part) => {
    const id = part.match(/^<h2 id="([^"]+)"/)?.[1];
    return id
      ? `<section class="doc-section" aria-labelledby="${id}">${part}</section>`
      : `<section class="doc-section doc-intro">${part}</section>`;
  })
  .join("\n");

const pagePath = (file: string): string => {
  const name = file.replace(/\\/g, "/").replace(/^.*\/site\/(?:pages\/)?|^.*\//, "").replace(/\.html$/, "");
  return name === "index" ? "/" : `/${name}`;
};

const rawDoc = (page: DocPage): string => linkedFor(readDoc(page.source), true);

const sizeLabel = (bytes: number): string => `${Math.max(1, Math.round(bytes / 1024))} KB`;

const docsHub = (guides: boolean): string => `<ul class="doc-rows">${DOC_PAGES.filter((page) => page.md && Boolean(page.guide) === guides).map((page) => `<li class="doc-row">
          <span class="doc-row-icon" data-icon="${page.guide?.icon ?? "docs"}" aria-hidden="true"></span>
          <div class="doc-row-copy">
            <h3><a href="${page.path}">${page.label}</a></h3>
            <p>${page.summary}</p>
            <p class="doc-row-meta"><span>/docs/${page.md}.md</span><span>${sizeLabel(Buffer.byteLength(rawDoc(page)))}</span>${page.status ? `<span class="tag">${page.status}</span>` : ""}</p>
          </div>
          <div class="doc-row-actions">
            <a class="button button-small button-primary" href="${page.path}" aria-label="Read ${page.label}">Read</a>
            <a class="button button-small button-quiet" href="/docs/${page.md}.md" download aria-label="Download ${page.label} as Markdown">Download .md</a>
          </div>
        </li>`).join("\n        ")}</ul>`;

/** On the list of guides in another language, the files are the ones written in it. */
const filesIn = (code: string, html: string): string => OWN_DOCS.filter((page) => page.language === code && page.md).reduce((text, page) => {
  const english = DOC_PAGES.find((entry) => entry.path === page.path);
  if (!english?.md) return text;
  const shown = (entry: DocPage): string => `<span>/docs/${entry.md}.md</span><span>${sizeLabel(Buffer.byteLength(rawDoc(entry)))}</span>`;
  return text.replace(shown(english), shown(page)).replaceAll(`href="/docs/${english.md}.md"`, `href="/docs/${page.md}.md"`);
}, html);

const markup = (source: string): string => marked.parse(linkedFor(legalText(readDoc(source), source.startsWith("docs/es/") ? "es" : "en", OPERATOR, LEGAL_UPDATED), false), { async: false }) as string;
const anchorsOf = (source: string): string[] => Array.from(markup(source).matchAll(/<h2>(.*?)<\/h2>/g), (match) => slug(match[1] ?? ""));

/** The day each file last changed, from the history of the code. Empty where there is none, as in a copy without it. */
const CHANGED: ReadonlyMap<string, string> = (() => {
  const days = new Map<string, string>();
  try {
    const git = (...args: string[]): string => execFileSync("git", args, { cwd: REPOSITORY, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], maxBuffer: 1 << 28 });
    if (git("rev-parse", "--is-shallow-repository").trim() === "true") return days;
    let day = "";
    for (const line of git("log", "--format=day %cs", "--name-only").split("\n")) {
      if (line.startsWith("day ")) day = line.slice(4);
      else if (line && !days.has(line)) days.set(line, day);
    }
  } catch { /* Not a clone. */ }
  return days;
})();
const lastChange = (path: string): string => {
  const language = LANGUAGES.find(({ code }) => path === `/${code}/` || path.startsWith(`/${code}/`))?.code;
  const plain = language ? path.slice(language.length + 1) : path;
  const page = (language ? OWN_DOCS : DOC_PAGES).find((entry) => entry.path === plain);
  const name = plain === "/" ? "index" : plain.slice(1);
  const day = [page?.source ?? "", `apps/web/site/${name}.html`, `apps/web/${name}.html`].map((file) => CHANGED.get(file) ?? "").sort().at(-1) || (page?.guide?.checked ?? "");
  return day && `<lastmod>${day}</lastmod>`;
};

/** Every page an assistant can also read as Markdown. Pages with a form answer with the guide to the same thing. */
function agentPages(): AgentPage[] {
  const documents = [...DOC_PAGES, ...OWN_DOCS].filter((page) => page.md).map((page) => {
    const english = DOC_PAGES.find((entry) => entry.path === page.path);
    return {
      path: page.language ? `/${page.language}${page.path}` : page.path, title: (page.language ? page.title : page.label) ?? page.title, summary: page.summary ?? page.description,
      file: `docs/${page.md}.md`, text: rawDoc(page), translated: Boolean(page.language), anchors: anchorsOf(english?.source ?? page.source), searchable: !page.status,
    };
  });
  const stands = (path: string, file: string): AgentPage => ({ path, title: "", summary: "", file, text: "", translated: false, anchors: [], searchable: false });
  return [
    ...documents,
    ...["/", "/docs", ...LANGUAGES.flatMap(({ code }) => [`/${code}/`, `/${code}/docs`])].map((path) => stands(path, "llms.txt")),
    ...["", ...LANGUAGES.map(({ code }) => `/${code}`)].flatMap((prefix) => [
      stands(`${prefix}/request`, "docs/links.md"),
      ...(BUY ? [stands(`${prefix}/buy`, "docs/buy.md")] : []),
      ...(SWAP ? [stands(`${prefix}/swap`, "docs/swap.md")] : []),
    ]),
  ];
}

/** The prices and what is free come from the API's own page, so they are written once. */
const LICENSE_DOC = "docs/api/HOSTED.md";
function licenseTerms(): (readonly [price: number, months: number])[] {
  const terms = Array.from(readDoc(LICENSE_DOC).matchAll(/\*\*\$(\d+)\*\* for (\d+)/g), ([, price, months]) => [Number(price), Number(months)] as const);
  if (terms.length !== 4) throw new Error(`${LICENSE_DOC} no longer says the price of each license.`);
  return terms;
}
const termCards = (): string =>
  `<ul class="term-list term-offer">${licenseTerms().map(([price, months]) => `<li><a class="term-card" href="/shop#plus-${months}"><span class="term-length">${months === 1 ? "1 month" : `${months} months`}</span><strong class="figure">$${price}</strong>${months > 1 ? `<span class="hint">about $${(price / months).toFixed(2)} a month</span>` : ""}</a></li>`).join("")}</ul>`;
const licenseTable = (): string => {
  const table = readDoc(LICENSE_DOC).split("\n## Limits and licenses\n")[1]?.match(/^\|[\s\S]*?\n(?=\n)/m)?.[0];
  if (!table) throw new Error(`${LICENSE_DOC} no longer compares free and licensed.`);
  return dressed(marked.parse(table, { async: false }) as string);
};

const publicSite = (): Plugin => ({
  name: "critorino-site",
  apply: "build",
  transformIndexHtml: {
    order: "pre",
    handler: (html, context) => {
      const own = OWN_DOCS.find((page) => context.filename.replace(/\\/g, "/").endsWith(`site/pages/${ownFile(page)}`));
      const path = own?.path ?? pagePath(context.filename);
      const source = html.match(/<!--DOCS:([\w/.-]+)-->/)?.[1];
      const rendered = source ? withToc(markup(source), own ? anchorsOf(DOC_PAGES.find((page) => page.path === own.path)?.source ?? "") : []) : { body: "", toc: "" };
      const { stage, body } = docStage(rendered.body, path, own);
      return withCounter(sharePreview(html), path).replace("</title>", () => `</title>${agentTags(SITE_URL)}${path === MISSING || path === "/item" || path === "/pay" ? "" : `\n  ${jsonLd(html, path, own)}`}`)
        .replace("<!--SITE-NAV-->", () => siteNav(path))
        .replace("<!--SITE-LINKS-->", () => navLinks(path))
        .replace("<!--SITE-MENU-->", () => siteMenu(path))
        .replace("<!--SITE-FOOT-->", siteFoot)
        .replace("<!--DOWNLOADS-->", () => downloadSection(REPO_URL, RELEASE, FDROID))
        .replace("<!--DOWNLOAD-PAGE-->", () => downloadSection(REPO_URL, RELEASE, FDROID, true))
        .replace("%WINDOWS_FILE%", downloadNames(RELEASE).windows)
        .replace("%LINUX_FILE%", downloadNames(RELEASE).linux)
        .replace("%REPOSITORY%", REPO_URL)
        .replace("<!--TERMS-->", termCards)
        .replace("<!--LICENSE-TABLE-->", licenseTable)
        .replace("<!--DOC-STAGE-->", () => stage)
        .replace(/<!--DOCS:[\w/.-]+-->/, () => sectioned(dressed(path === "/api" ? body.replace(/<td><code>([a-z_]+)<\/code><\/td>(?=\s*<td>[45]\d\d<\/td>)/g, '<td id="$1"><code>$1</code></td>') : body)))
        .replace("<!--TOC-->", () => (own ? rendered.toc.replace("<ol>", "<ol data-own>") : rendered.toc))
        .replace("<!--DOCS-GUIDES-->", () => docsHub(true))
        .replace("<!--DOCS-REFERENCE-->", () => docsHub(false))
        .replace("<!--GUIDE-LINKS-->", guideLinks)
        .replaceAll("%API_URL%", API_URL)
        .replaceAll("%TELEGRAM%", TELEGRAM)
        .replaceAll("%COMMUNITY%", COMMUNITY)
        .replaceAll("%SITE_URL%", SITE_URL);
    },
  },
  writeBundle(options) {
    const out = options.dir ?? "";
    for (const [from, to] of Object.entries(SITE_PAGES)) {
      mkdirSync(dirname(resolve(out, to)), { recursive: true });
      renameSync(resolve(out, from), resolve(out, to));
    }
    rmSync(resolve(out, "site"), { recursive: true, force: true });
    const { link } = JSON.parse(readFileSync(resolve(out, "agents.json"), "utf8")) as { link: string };
    appendFileSync(resolve(out, "_headers"), siteHeaders(link, LANGUAGES.map(({ code }) => code)));
  },
  async generateBundle() {
    for (const [name, value] of [["CRITORINO_OPERATOR", OPERATOR.name], ["CRITORINO_OPERATOR_COUNTRY", OPERATOR.country], ["CRITORINO_CONTACT", CONTACT]]) if (!value) this.warn(`${name} is not set: the legal pages use generic wording instead.`);
    const emit = (fileName: string, source: string): void => { this.emitFile({ type: "asset", fileName, source }); };
    emit("llms.txt", llmsTxt());
    emit("blocked.json", `${JSON.stringify(await Promise.all((process.env["CRITORINO_BLOCKED"] ?? "").split(/[\s,]+/).filter(Boolean).map(addressMark)))}\n`);
    emit("llms-full.txt", [SUMMARY, readDoc("docs/api/LINKS.md"), readDoc("docs/api/INTEGRATIONS.md"), readDoc("docs/OPEN-SOURCE.md"), ...GUIDE_PAGES.filter((page) => FULL_GUIDES.includes(page.md ?? "")).map((page) => readDoc(page.source)), ...(BUY ? [readDoc("docs/api/BUY.md")] : []), ...(SWAP ? [readDoc("docs/api/SWAP.md")] : [])].join("\n\n"));
    for (const page of [...DOC_PAGES, ...OWN_DOCS]) if (page.md) emit(`docs/${page.md}.md`, rawDoc(page));
    emit("docs/hosted-openapi.json", readDoc("docs/api/hosted-openapi.json"));
    const agents = agentFiles({
      siteUrl: SITE_URL, apiUrl: API ? API_URL : null, summary: SUMMARY, contact: CONTACT, pages: agentPages(),
      skill: readFileSync(resolve(REPOSITORY, "skills/accept-crypto-payments/SKILL.md"), "utf8"),
      indexNowKey: /^[0-9a-f]{32}$/.exec(process.env["CRITORINO_INDEXNOW_KEY"] ?? "")?.[0] ?? "",
      registryKey: /^[\w+/=]{40,60}$/.exec(process.env["CRITORINO_MCP_REGISTRY_KEY"] ?? "")?.[0] ?? "",
    });
    for (const [file, text] of Object.entries(agents)) emit(file, text);
    // The downloaded programs read this one once a day.
    if (RELEASE) emit("downloads.json", `${JSON.stringify(RELEASE)}\n`);
    emit("sitemap.xml", [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...["/", "/request", ...(BUY ? ["/buy"] : []), ...(SWAP ? ["/swap"] : []), "/docs", "/support", ...(API ? ["/shop", "/license"] : []), ...(REPO_URL ? ["/download"] : []), ...DOC_PAGES.map((page) => page.path)].flatMap((path) => [path, ...(isTranslated(path) ? LANGUAGES.map(({ code }) => `/${code}${path}`) : [])]).map((path) => `  <url><loc>${SITE_URL}${path}</loc>${lastChange(path)}</url>`),
      "</urlset>",
      "",
    ].join("\n"));
  },
});

/** The script other people put on their own pages. One file with a fixed name, so what they pasted keeps working. */
const unlockScript = (): Plugin => ({
  name: "critorino-unlock",
  apply: "build",
  async writeBundle(options) {
    await build({
      configFile: false, root: import.meta.dirname, publicDir: false, logLevel: "warn",
      plugins: [{ name: "address", transform: (code) => code.replaceAll("%API_URL%", API_URL) }],
      build: { outDir: options.dir ?? "", emptyOutDir: false, target: "es2022", rollupOptions: { input: resolve(import.meta.dirname, "src/unlock/main.ts"), output: { format: "iife", entryFileNames: "unlock.js" } } },
    });
  },
});

/** Which addresses run code on Cloudflare. The rest are plain files, which are free and unlimited there. */
const cloudflareRoutes = (site: boolean): Plugin => ({
  name: "critorino-routes",
  apply: "build",
  generateBundle() {
    const pages = site ? agentPages().map(({ path }) => path.replace(/\/guides\/.*/, "/guides/*")) : [];
    this.emitFile({ type: "asset", fileName: "_routes.json", source: `${JSON.stringify({ version: 1, include: [...new Set(["/api/*", ...(site ? ["/.well-known/search"] : []), ...pages])], exclude: [] }, null, 2)}\n` });
  },
});

/** Google cuts titles near here, and shows the name of the site by itself. */
const TITLE_SHOWN = 60;
const BRAND_LENGTH = " | Critorino".length;
const TOOL_PAGES = ["/request", "/buy", "/swap"];
/** Shown for every address that does not exist, with a 404 status, so search engines never store it as a page. */
const MISSING = "/404";
/** Every page written in each language. */
const OWN_PAGES = ["/", "/docs", "/support", ...(API ? ["/shop", "/license"] : []), ...(REPO_URL ? ["/download"] : []), ...TOOL_PAGES, ...OWN_DOCS.map((page) => page.path)];
const isTranslated = (path: string): boolean => OWN_PAGES.includes(path);

const languages = (mode: string): Plugin => {
  const site = mode === "site";
  const siteUrl = site ? SITE_URL : "";
  return {
    name: "critorino-languages",
    apply: "build",
    writeBundle(options) {
      const out = options.dir ?? "";
      const paths = site ? [...OWN_PAGES, MISSING] : TOOL_PAGES;
      const others = site ? DOC_PAGES.map((page) => page.path).filter((path) => !paths.includes(path)) : [];
      const fileOf = (path: string): string => (path === "/" ? "index.html" : pageFile(path));
      for (const path of [...paths, ...others]) {
        const known = paths.includes(path);
        const link = languageLink(null, path, known);
        for (const file of [fileOf(path), ...OWN_DOCS.filter((page) => site && page.path === path).map(ownFile)]) {
          const html = readFileSync(resolve(out, file), "utf8").replace("<!--LANG-->", known || site ? link : "");
          const canonical = siteUrl && !html.includes('rel="canonical"') ? `\n  <link rel="canonical" href="${siteUrl}${path}" />` : "";
          writeFileSync(resolve(out, file), known && siteUrl && path !== MISSING ? html.replace("</title>", `</title>${canonical}\n  ${alternates(siteUrl, path)}`) : html);
        }
      }
      const missing = writeLanguages(out, siteUrl, paths.map((path) => ({
        path,
        file: fileOf(path),
        ...(site ? { own: Object.fromEntries(OWN_DOCS.filter((page) => page.path === path).map((page) => [page.language ?? "", { file: ownFile(page), texts: [page.title, `${page.title} | Critorino`, page.description, page.share] }])) } : {}),
      })));
      for (const { code } of site ? LANGUAGES : []) {
        const list = resolve(out, code, "docs.html");
        writeFileSync(list, filesIn(code, readFileSync(list, "utf8")));
      }
      rmSync(resolve(out, OWN_FOLDER), { recursive: true, force: true });
      for (const file of site ? readdirSync(out, { recursive: true, encoding: "utf8" }).filter((name) => name.endsWith(".html")) : []) {
        const html = readFileSync(resolve(out, file), "utf8");
        writeFileSync(resolve(out, file), html.replace(/<title>(.*?) \| Critorino<\/title>/, (whole, title: string) => (title.replace(/&\w+;/g, "&").length + BRAND_LENGTH > TITLE_SHOWN ? `<title>${title}</title>` : whole)));
      }
      if (missing.length) this.error(`These texts have no translation. Add them to apps/web/languages:\n  ${missing.join("\n  ")}`);
    },
  };
};

const PAGES: Record<string, string> = { index: "index.html", watch: "watch.html", pay: "pay.html", request: "request.html", buy: "buy.html", swap: "swap.html" };
const PAGES_BY_MODE: Record<string, Record<string, string>> = {
  production: PAGES,
  development: PAGES,
  app: { index: "index.html", watch: "watch.html", request: "request.html", buy: "buy.html", swap: "swap.html" },
  checkout: { pay: "pay.html", request: "request.html", buy: "buy.html", swap: "swap.html" },
  site: { home: "site/index.html", docs: "site/docs.html", support: "site/support.html", missing: "site/404.html", ...(API ? { shop: "site/shop.html", license: "site/license.html" } : {}), ...(REPO_URL ? { download: "site/download.html" } : {}), ...Object.fromEntries(DOC_PAGES.map((page) => [page.path.slice(1).replace("/", "-"), `site/pages/${pageFile(page.path)}`])), ...Object.fromEntries(OWN_DOCS.map((page) => [`own-${page.language}-${page.path.slice(1).replace("/", "-")}`, `site/pages/${ownFile(page)}`])), pay: "pay.html", ...(API ? { item: "item.html" } : {}), request: "request.html", buy: "buy.html", swap: "swap.html" },
};

export default defineConfig(({ mode }) => {
  if (mode === "site") writeDocPages();
  return {
  root: import.meta.dirname,
  plugins: [siteOnly(mode), contentSecurityPolicy(), serverRegistry(), cloudflareRoutes(mode === "site"), ...(mode === "site" ? [publicSite()] : []), ...(mode === "site" && API ? [unlockScript()] : []), drawings(), ...(["site", "checkout", "production", "app"].includes(mode) ? [languages(mode)] : [])],
  // Styles name their fonts from their own folder, so a copy installed under a path still finds them.
  experimental: { renderBuiltUrl: (_name, { hostType }) => (hostType === "css" ? { relative: true } : undefined) },
  build: {
    outDir: mode === "site" ? "dist-site" : mode === "app" ? "dist-app" : "dist",
    emptyOutDir: true,
    target: "es2022",
    modulePreload: { polyfill: false },
    rollupOptions: {
      input: Object.fromEntries(
        Object.entries(PAGES_BY_MODE[mode] ?? PAGES).map(([name, file]) => [name, resolve(import.meta.dirname, file)]),
      ),
    },
  },
  server: {
    proxy: { "/api": "http://localhost:3001" },
  },
  };
});
