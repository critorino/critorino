# Being found: search engines and AI agents

What the public site (`npm run build:site`) tells search engines and assistants, and why. A self-hosted copy has none
of it: its pages ask not to be indexed, because they repeat the public ones.

## What is served

| Address | For | Made from |
|---|---|---|
| `/robots.txt` | Everyone. Names the assistants' robots and says search, answers and training are all allowed | `site-agents.ts` |
| `/sitemap.xml` | Search engines | the list of pages in `vite.config.ts`, each with the day its file last changed in Git |
| Structured data in every page | Search engines | `jsonLd` in `vite.config.ts`: the site's name (home), its place in the site, and its questions |
| Titles under 60 letters | Search results | the build drops "\| Critorino" from a longer one, because Google shows the site's name by itself |
| Any page with `Accept: text/markdown` | Coding assistants, which ask for Markdown before HTML | the same documents as the page |
| `/.well-known/search?q=...` | Agents that look for one thing without reading the whole site | an index of every section, made by the build |
| `/.well-known/agent-skills/` | Assistants that install skills | `skills/accept-crypto-payments/SKILL.md` |
| `/.well-known/ai-catalog.json`, `/.well-known/api-catalog` | Registries and scanners. The API appears only when it is open | `site-agents.ts` |
| `/llms.txt`, `/llms-full.txt`, `/docs/*.md` | People who paste a file into an assistant, and the few tools that read them | the documents in `docs/` |
| `Link` header and `agent:` tags on the pages | Pointing to all of the above | `site-agents.ts` |

Both hosts answer the same: `apps/server/src/agents.rs` on your own server and `functions/_middleware.ts` on
Cloudflare. The build does the ranking, so they only add up numbers, and `tests/conformance/site.test.ts` compares
their answers. `_routes.json` lists the addresses that run code on Cloudflare; everything else there is a plain file.

`/.well-known/search` follows the address and answer format Cloudflare introduced for its own Search for Agents. If
the domain is on Cloudflare, leave that switch off, or it answers instead of this one.

## What matters, in order

1. **Pages that answer one question** with facts, a date and sources (`apps/web/site/guides/`). Google says no special
   file or markup helps in its AI answers. It ranks pages.
2. **Links to every page from every page**, in the footer. A new site's pages wait longest when nothing links to them.
3. **Asking to be indexed**, page by page, after each release.
4. **Being mentioned elsewhere.** Assistants mostly name products they read about on other people's pages.
5. The machine files above. They help an agent that has already arrived.

## After each release

```bash
CRITORINO_INDEXNOW_KEY=<32 hexadecimal characters> npm run build:site
# publish apps/web/dist-site, then:
CRITORINO_INDEXNOW_KEY=<the same> npm run indexnow             # shows the pages whose words changed
CRITORINO_INDEXNOW_KEY=<the same> npm run indexnow -- --send   # tells Bing, Yandex, Naver, Seznam and others
```

Make the key once with `openssl rand -hex 16`. It is not a secret: the site publishes it to prove the request is
yours. Google does not take part. Use URL Inspection in Search Console, then "Request indexing", for each new page: about ten a day.
Brave takes one address at a time at `search.brave.com/submit-url`.

## Settings

| Variable | Effect |
|---|---|
| `CRITORINO_INDEXNOW_KEY` | Publishes the key file that `npm run indexnow` needs |
| `CRITORINO_MCP_REGISTRY_KEY` | Publishes `/.well-known/mcp-registry-auth`, which proves the domain to the MCP registry. The public half only |
| `CRITORINO_CONTACT` | Also publishes `/.well-known/security.txt` |
| `CRITORINO_API=on` | Adds the API to the catalogs |

## One address

Serve one host name and send the others to it (`www` to the bare domain, `http` to `https`). On Cloudflare Pages the
`*.pages.dev` copy already asks not to be indexed.
