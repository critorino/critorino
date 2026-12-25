# The checkout

The page a customer sees. Source in `apps/web/pay.html` and `apps/web/src/checkout/`, built by
`npm run build:web` into `apps/web/dist`. File names below are relative to `apps/web`.

## Files

| File | Holds |
| --- | --- |
| `src/checkout/main.ts` | Flow: open the link, choose coin and network, quote, show, watch, finish |
| `src/checkout/wallets.ts` | In-browser payment: EIP-6963 EVM wallets, TronLink, UniSat, Xverse and Leather |
| `src/checkout/watch.ts` | Reads the deposit address every 15 s, and at once when the customer comes back to the page |
| `src/checkout/memory.ts` | What this browser already did about the link |
| `src/lib/store.ts`, `src/lib/poll.ts` | Storage that may be off; asking again until an answer is final |
| `src/lib/site.ts` | Base path, network settings, prices |
| `src/lib/i18n.ts` | Language choice, `{placeholder}` formatting, `data-t` static text |
| `src/lib/qr.ts` | QR matrix and PNG export |
| `src/lib/dom.ts` | Element lookup, toast, copy, download, menus |
| `src/styles/` | `tokens.css`, `base.css`, `components.css` are shared with the console |

Link decoding, quotes, payment URIs, receipts and translations come from `packages/core`; the page
adds none of its own.

## Where settings come from

1. The link names its environment (`c`: mainnet or testnet).
2. The page asks `/api/config`. If a server answers and serves a different environment, the page
   refuses the link. If it answers with the same one, its RPC and token overrides are used.
3. With no server (a static host), the page uses `networksFor(env)` from `packages/core/networks`.
   A testnet link shows a "Test network" tag.

Prices: `/api/prices` first. When there is no server, or it has no price of the last ten minutes, the page asks the price
services itself (`packages/core/src/prices.ts`: CoinGecko, then DefiLlama). With no price at all, only USDC and USDT go
on, at a dollar each, and the quote says so.

The amount of a coin that moves holds for 15 minutes. Then the page asks for a new price and changes the amount on
screen; a payment of the earlier amount still counts for ten more minutes. It does not change once part of it has arrived.

## When the page loads again

Phones often reload a page when somebody comes back from their wallet app. `memory.ts` keeps, in that browser only, the
coin, network and amount chosen, what the address held when the payment began, a card payment or conversion under way, and
how it ended. So a payment that landed in the meantime is found, a paid link says it is paid, even after its deadline, and
nobody is asked twice. Links are told apart by who is paid, for what and how much (`brandDigest`), because two shops can use
the same order number. What an address held is trusted for an hour after the page was last open; payments under way are
kept three days and finished ones thirty. With storage turned off everything works except this.

## Layout

- Phones and tablets: one column. The order card comes first, then the payment pane.
- From 1024 px: the payment pane on the left, the order card on the right, sticky, so the amount
  and what it is for stay in view while the customer works through coin, network and payment.
- The payment pane is a size container. From 500 px wide, the QR code sits beside the amount,
  the address, the wallet button and the explorer link, so the whole payment fits one screen.
  Narrower, the amount due sticks to the top of the pane and "Open in my wallet app" comes first.
- Coin and network choices show Critorino's own marks (`src/lib/icons.ts`); the amount due shows
  the coin's mark.

## Payment states

| State | Means | Shown as |
| --- | --- | --- |
| Watching | Address on screen, nothing new seen | Pulsing line under the payment block |
| Partial | Something arrived, under 99.9% of the quote | Amount received and amount still to send |
| Sent | A browser wallet returned a transaction id | "Payment sent", watching continues |
| Seen | The address shows at least 99.9% of the quote, not confirmed yet (Bitcoin) | "Payment seen", watching continues |
| Received | The address gained at least 99.9% of the quote, confirmed | "Payment received", return to the store |
| Expired | Deadline passed before payment | Error stage; not shown once a payment was sent |

"Received" comes only from the chain, never from a wallet's word. The first reading is the baseline,
so funds already at the address never count for this order. If a later reading is lower, it may be money moved
out or a node that lags behind, so the baseline comes down only after the balance has stayed lower for two and a
half minutes (`trackBalance` in `packages/chains/src/deposit.ts`). The console applies the same tolerance.

## Deadline, late and overpaid payments

- When the deadline passes while the customer is on the payment step, the page hides the QR code,
  amount and address (so nobody starts a payment at a stale price) and keeps watching for 15
  minutes, saying so. A payment that arrives then is shown as received, with a note that it came
  after the deadline. A card payment or a conversion under way is not cut short: the deadline is for starting
  one. After the 15 minutes, or if the deadline passes before the payment step, the
  link shows as expired.
- A payment counts as complete at 99.9 % of the amount (`isEnough` in `packages/core/invoices`),
  the same rule as the console. Less shows how much is still missing.
- More than 100.1 % is reported as an overpayment: the customer is told how much extra they sent and
  to give the seller an address they control for the refund.

## Card option

Shown as a **Card** choice next to the coins when the link carries `card` (`w` in the encoded
form), it has a Polygon address, it is priced in USD or USDC, it is a mainnet link, and the server's
`/api/config` names a `cardApi`. Code: `src/checkout/card.ts`, client in `packages/core/src/card.ts`.

1. Choosing it fetches a quote and shows the card total, who covers the service fee, the provider's own fee, and
   the identity checks the provider may ask for. The percentage and what the seller receives appear only when the
   customer covers the fee, because only then is it in their total.
2. The customer types an email (sent to the card provider for the receipt, not kept) and continues.
   The page starts a session, remembers it, and navigates to the provider's page in the same tab. Inside a frame, which
   providers refuse, it offers a link to it.
3. Back on the link, the card step goes on: it can open the provider's page again, and it asks about the session until it reads
   `paid` (then the receipt view with the Polygon transaction), `underpaid` (a notice and a button to
   our support) or `expired` (the form again).

## Another coin

It is always the last choice. A conversion has a flat cost of a few dollars, so under $50 (`SMALL_DOLLARS` in
`src/checkout/main.ts`) the choice says that it costs more, and its step suggests the other coins of the page.

Code: `src/checkout/swap.ts`. The customer picks the coin they hold, gives a refund address and gets a deposit
address. Once the service has seen the deposit, the address, amount and QR code disappear, so nobody pays twice. A
conversion held for a manual check shows its reference and a button to `/support` with that reference filled in, in
the customer's language. The seller cannot see conversions, so they are not sent there. When a copy uses someone else's
conversion service, the notice names the seller instead, because our support cannot see it either
(`helpLink` in `packages/core/src/services.ts`).

## Security

- Content Security Policy in the built page: scripts and styles from the page's own origin only,
  images from the origin or `data:` (wallet icons), connections to the origin and `https:` (RPCs).
  The dev server has no policy, so Vite's live reload works.
- Fonts, scripts and images come from the same site as the page. Wallets without an announced icon show their initial.
- The server adds `nosniff`, `no-referrer` and `DENY` framing, and caches hashed assets for a year.
  `_headers` does the same on static hosts.
- The return URL is followed only after payment, only over http or https, and automatically only on
  the same origin, after a 10 s countdown the customer can stop.
- The Bitcoin wallet library loads only when someone pays from a Bitcoin browser wallet.
