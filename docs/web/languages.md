# Languages

The public pages exist in English and Spanish. English keeps the plain address (`/buy`); every other
language has its own (`/es/buy`), so search engines index real pages and a shared link keeps its language.
Nobody is redirected by their browser's language; the header and `hreflang` tags offer the other one.

| What | Where its other languages live |
|---|---|
| Public pages: home, request, buy, swap, support, docs list | `apps/web/languages/es.ts`, `PAGES` |
| Text those pages write while in use | Same file, `SCRIPTS`; messages from shared code and services, `MESSAGES` |
| Guides and legal pages | Whole documents in `docs/es/` |
| Answers to common questions (`/guides/...`) | `apps/web/site/guides/` and its `es/` folder; titles, summaries and dates in `apps/web/site-guides.ts` |
| The customer's checkout | `packages/core/src/i18n.ts`, by the link's language, then the browser's |
| Developer reference (links, API, cards) | English only; Spanish pages link to it |

## How it is built

After the English pages are built, `apps/web/languages/index.ts` writes each one again in every language. A
text is the whole content of an element, with inner tags as numbers (`See the <1>terms</1>.`), so a
translation can move words around. A Spanish page carries its script's texts as data; English pages
carry nothing extra.

**The build stops if any text has no translation**, and lists it. So when you change an English text on a
public page, change its key in `es.ts` too. `apps/web/test/languages.test.ts` also checks that every
translation keeps the tags, values and numbers of its English, that no script text is missing or left over,
and that the documents in `docs/es/` have the same sections, code, links and figures.

## Writing Spanish

- Public pages and guides say "tú". The customer's checkout says "usted".
- Neutral Latin American words: *billetera*, *enlace*, *monto*, *tarjeta débito o crédito*.
- Words that go wrong are listed at the top of `es.ts`: *check* is a *verificación*, never a cheque; *crypto*
  is *cripto*, never encryption; *free* is *gratis*, never *libre*.
- Names of coins, networks and files stay as they are.

## Adding a language

1. Copy `es.ts` and translate the values, keeping `<1>` and `{x}`.
2. Copy the documents in `docs/es/` and translate them.
3. Add an entry to `LANGUAGES` in `index.ts`, the documents to `OWN_DOCS` in `vite.config.ts`, and the code to
   `LANGUAGES` in `apps/server/src/http.rs`. Add `/<code>/buy` and `/<code>/swap` to `apps/web/public/_headers`
   and `vercel.json`, so they can be embedded.
4. For the checkout, add the language to `packages/core/src/i18n.ts`.

## Answers that name other companies

A page in `apps/web/site/guides/` answers one question people search for. When it states a price, a country or a date
of another company, it links the page where that was read under "Sources", and `checked` in `site-guides.ts` holds the
day it was read. The page, the sitemap and the data for search engines all show that date. Read the sources again before
you change it; a test fails if the text and `checked` disagree.
