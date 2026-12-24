# Payment links and amounts

Source: `packages/core/src/paylink.ts`, `packages/core/src/amounts.ts`.
Tests: `packages/core/test/`.

## Why the order lives in the link

There is no database, so a payment link cannot be a row the checkout looks up. Everything the
customer's browser needs travels in the link: order reference, label, amount, deadline and the
receiving address on each rail.

The payload sits in the URL **fragment** (`/pay#...`), never the query string. Browsers do not send
the fragment to the server, so payment details stay out of access logs, referrer headers and
proxies, and the checkout works from a static host with no backend.

Everything in a link is public by design. There is no key material in it and there must never be.

## Encoding

- JSON, then **base64url** without padding. Links are pasted into chat apps, emails and QR codes;
  `+`, `/` and `=` survive none of them reliably.
- Decoding is strict: invalid base64, invalid UTF-8, a wrong version, a missing field or a malformed
  value throws. A checkout that renders half a payment is worse than one that refuses to render.
- Validation runs on **decode as well as on creation**: a link is a string anyone can edit in
  transit, and what survives to the checkout decides where the customer's money goes.

## Fields (format 1)

| Key | Meaning | Rules |
|---|---|---|
| `v` | Format version | Must be 1. A future version is refused, not guessed at |
| `o` | Order reference | Letters, digits and dashes, up to 40. Critorino's own `CRT-XXXX-XXXX` or a host store's reference |
| `l` | Label shown to the customer | Required, trimmed, cut to 80 characters |
| `a` | Amount in USD | Positive, at most two decimals |
| `e` | Deadline, epoch milliseconds | Or `null` for none |
| `c` | `mainnet` or `testnet` | Required: otherwise a testnet link looks identical to a mainnet one |
| `i` | Derivation index of the addresses | Whole number, zero or more |
| `r` | Receiving address per network | At least one; unknown networks are ignored |
| `k`, `n` | Pinned coin and network | Optional. Omitted when open, so older checkouts read the link unchanged |
| `u` | Return address after payment | Optional; http or https only (anything else would be an open redirect) |
| `g` | Customer language | Optional; a tag such as `es-CO` |
| `m` | Amount in the customer's currency, preformatted by the store | Optional; display only, never converted here |

## Fields added in format 2

Format 2 is emitted only when one of these is used, so a plain link stays format 1 and opens in
older checkouts. Every format 2 field is validated on decode exactly as on creation.

| Key | Meaning | Rules |
|---|---|---|
| `q` | Amount in the pinned coin, as a decimal string | Replaces `a` (which is then `null`). Needs `k`. At most the coin's decimals (BTC 8, ETH 18, USDC and USDT 6). The checkout asks for exactly this, with no price lookup |
| `t` | Title: what the payment is for | Up to 120 characters; control characters become spaces |
| `d` | Note to the customer | Up to 500 characters; line breaks kept |
| `p` | Product image | https only, no user or password in the URL, up to 500 characters. Loaded by the customer's browser with no referrer |
| `s` | Order summary: `[name, quantity, unit price]` | 1 to 25 items; whole quantities 1 to 100,000; prices in the request currency |
| `x` | Adjustments: `s` shipping, `t` tax, `d` discount | Need `s`. Items plus shipping and tax minus discount must equal the amount exactly |

The exact-sum rule is the point of carrying a summary at all: a link edited in transit to show a
cheaper summary than it charges, or the reverse, is refused instead of rendered.

## The readable form

`packages/core/src/readable-link.ts` accepts `/pay#to=base:0x..&amount=25&name=..`, documented for
people and agents in `docs/api/LINKS.md`. It is parsed into the same payload through
`createPayload`, so it carries no rule of its own beyond the field names. A fragment containing `=`
is readable; base64url never contains `=`, so the two forms cannot be confused. Without `ref`, the
reference is a hash of the fragment (`REQ-XXXX-XXXX`), so a reload shows the same reference.

## Order references

`CRT-` plus two groups of four from an alphabet without `0 O 1 I L U V`: references are read aloud
and typed into support forms. They are random, not sequential: a counter would leak order volume to
anyone holding two links.

## Rails

`COIN_RAILS` is what a customer may be **asked to pay**. A network's `tokens` in `networks.ts` is what the
console **looks for**, and it is wider on purpose: funds sent to a rail that is not sold are still found.

- USDC does not exist on TRON.
- USDT is not sold on Base, Arbitrum or Polygon; its contracts there stay watched.
- TRX is held as gas, never quoted.

A pin narrows the menu rather than preselecting it: a link that printed an amount in one coin must
not let the customer pay in another.

## Amounts

**No amount ever passes through floating point.**

- Dollar amounts become integer cents. More than two decimals is refused, not rounded.
- Quotes are integer division that **rounds up** (rule 4). Rounding down would quote less than the
  invoice asks for, and the merchant's own check would then reject a correct payment.
- Prices may arrive as JSON numbers, including exponent notation such as `1e-7`; they are expanded to
  exact decimals before use.
- Quotes are returned as plain decimal strings at the coin's quote precision (BTC 8, ETH 6, USDC and
  USDT 2).
- `parseAmountToAtomic` reads what a person types. It **refuses commas**: in Spanish and many other
  languages `1,5` means one and a half, and removing the comma would read it as fifteen.

## A volatile coin with no deadline

A link pinned to BTC or ETH prints a coin amount quoted once. Without a deadline that amount is an
open-ended promise whose dollar value drifts with the market, so the console warns. Stablecoins are
not flagged: their drift is smaller than the quote rounding.

## Wallet URIs

- Bitcoin: BIP-21 with `amount` and the order reference as `message`. The store label is left out:
  it costs QR modules and wallets display it inconsistently.
- EVM native: EIP-681 with the value in wei and the chain id.
- EVM token: EIP-681 addressed to the **token contract** with `/transfer`, recipient and amount as
  arguments. Addressing the recipient directly would ask the wallet for a native transfer.
- TRON: no URI standard exists, so the QR is the bare address and the page states the amount
  separately.
