# Receipts and language (`packages/core`)

## Receipts (`receipt.ts`)

A payment request can leave the app in four forms. All are built on the device with no server.

| Function | Output | Constraint it is built around |
|---|---|---|
| `receiptHtml` | A standalone page | Opens offline years later: no script, no remote asset, a Content Security Policy that forbids both |
| `receiptPdf` | PDF bytes | Written directly; the QR is vector squares so it prints sharp at any size |
| `emailSnippet` | Inline-styled table | Mail clients strip `<style>` and block images, so there is no QR, only a link |
| `mailtoUrl` | `mailto:` link | Plain text; spaces as `%20` because some clients paste `+` literally |

Two shapes:

- **Pinned**: coin, network and address are known (made at the checkout). States the exact amount
  and carries the wrong-network warning.
- **Link only**: made before the customer chooses. Lists the coins this link accepts and points to
  the link. It never shows an address or an amount in a coin.

Rules every format follows:

- All text is escaped.
- Only `http` and `https` links become buttons or PDF link areas. Anything else is dropped.
- The PDF writes Latin-1 bytes one per character, so byte offsets in the cross-reference table stay
  correct. Characters outside Latin-1 are transliterated or dropped.
- A long payment link grows the PDF page instead of running off the bottom.

The download helpers (Blob, canvas PNG) are browser code and live with the pages.

## Language (`i18n.ts`)

- Dictionaries are keyed by the English sentence, so a missing entry renders correct English and
  never a key.
- `resolveLocale(linkLocale, browserLanguages)` picks the link's `g` field first, then the browser's
  list, then English.
- `createTranslator(locale)` returns a function. There is no shared current language, so the app and
  a receipt being generated can use different languages at once.
- Identifiers are never translated: coin names, networks, addresses, amounts and order references.
  A test checks that every dictionary entry keeps the identifiers of its source sentence.

Adding a language: add its code to `SUPPORTED_LOCALES` and a dictionary to `STRINGS`. Entries are
written by hand, not machine-filled, because a mistranslation on a payment screen costs money.
