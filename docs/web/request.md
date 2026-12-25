# Request page

Source: `apps/web/request.html`, `apps/web/src/request/main.ts`.
File names below are relative to `apps/web`. Shared parts: `src/lib/order-details.ts` (details form), `src/lib/preview.ts` (live preview), `src/lib/share.ts` (link, QR, PDF, email),
`src/styles/order.css` (the order card, shared with the checkout). The card and any-coin options come
from `src/lib/pay-options.ts`, shared with the console's payment form. They also suggest an Ethereum address when there is none.

## What it is

A public form that turns addresses the visitor already owns into a payment link. It is served on
every deployment at `/request`, including the checkout-only port and the public site, because it
holds no secret and reaches no key.

## What it stores

Nothing on any server. The link it produces is the only copy of the request. The one exception is
opt-in: "Remember my name and addresses on this device" keeps them in the browser's local storage
under `critorino.request.v1`, with a button to forget them, and the list of links made on this device
(order number, addresses, deadline) under `critorino.request.issued.v1`, so the reused-address warning
survives a reload. Only public data is kept there, and "Forget" removes both.

## Behaviour

- **Networks** follow the server's `chainEnv` when `/api/config` answers. On a static host with no
  API, the visitor chooses real or test networks.
- **Wallets, not networks.** The visitor pastes one address per wallet. `detectAddress`
  (`packages/chains/src/addresses.ts`) recognises it and lists every offered network it is valid
  on: a `0x` address covers Ethereum, Base, Arbitrum, Polygon and BNB Smart Chain; Bitcoin, TRON and
  Solana addresses cover one network each. Each network shows as a chip the visitor can switch off.
  The address is checked in full when the field loses focus (EVM checksum, lowercase corrected; TRON
  Base58Check; Bitcoin by network; Solana curve point and known programs refused). An invalid
  address, or the same network on two wallets, blocks creation and says what is wrong.
- **Coins offered** are derived from the addresses entered. Pricing in a coin pins that coin.
- **The preview** is built from the same `orderSummary` the checkout uses, so it cannot drift from
  what the customer sees.
- **The details form** adds title, product image, items, shipping, tax, discount and a note. "Use
  as amount" copies the exact items total into the amount; the link is refused if they disagree.
- **Layout.** One form card with two required parts (who gets paid, amount) and two optional
  parts that open in place (order details, options). On wide screens the preview and the create
  button stay pinned beside the form; on narrow screens a bar fixed to the bottom shows the amount
  and the create button, and errors also appear as a toast so they are seen without scrolling.
- **Marks.** Network chips and the preview's coin list carry the coin and network marks. A coin
  accepted on several networks shows their marks in one row; the names are in its tooltip and
  accessible label.
- **Reused addresses.** Every link made on the page is listed in memory (address, deadline). When
  a new link uses an address that is on a link still open (before its deadline, or within 7 days for
  a link with no deadline), the page warns once and creates it on the next press. Solana is exempt:
  each Solana link carries its own reference. With "Remember on this device" on, the list is also
  kept in the browser so the warning survives a reload; "Forget" clears it. Logic in
  `packages/core/src/reuse.ts`.
- **Output** replaces the preview in place: the link (copy, open), a QR code (not offered when the
  link is too long to scan reliably), a PDF, a self-contained web page and an email draft. Editing
  anything afterwards marks the link as out of date and the button becomes "Update payment link".
- **Links point at** `CRITORINO_PUBLIC_URL` when the server sets one, otherwise this page's origin.

## Privacy notes

- The product image is fetched by the customer's browser from the host in the link, with no
  referrer. That host learns the customer's IP address; the hint under the field says so.
- The page and the checkout allow `img-src https:` for that image. The console keeps
  `img-src 'self' data:`.
