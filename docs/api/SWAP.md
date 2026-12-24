# Swap crypto

Swap between thousands of coins and networks without an account. The coins go straight to the
person's own wallet. The page is at `/swap`; it also works inside your page as a widget, or through
the API below. Where a site has swaps switched off, the page says so and creates nothing.

## What the customer is told before sending

- **The amount is an estimate.** The rate floats and is set when their deposit arrives, so they may
  receive a little more or less than the quote.
- **Fees.** Every fee is already taken out of the estimate: Critorino's, 1% today, the exchange's and
  the network's. The page lists them under Details. Every fee of every service is in
  [What Critorino charges](./HOSTED.md#what-critorino-charges).
- **A refund address is required**, for the coin they send, in case the swap cannot finish. It must
  be an address they control, not an exchange deposit address.
- **Identity checks.** Most swaps ask for nothing. The service screens every transaction, and a
  flagged one may be asked for a photo ID, a selfie or the source of funds before it finishes; the
  coins wait or go back to the refund address. Critorino never sees these documents.

- **Who can use it.** The exchange service decides which countries and people it accepts. It checks every order, and can ask for
  ID, refuse it, or hold it while it checks. To do that it receives the person's IP address, browser, language, time zone and
  system with each order. Critorino passes them on and keeps none of it.

## Link and widget

`/swap#from=btc:btc&to=xmr:xmr&amount=0.01&address=<payout>` opens the page pre-filled. Coin ids are
`ticker:network` as listed by the API. Every field is optional.

```html
<a href="https://critorino.com/swap#from=btc:btc&to=xmr:xmr">Swap coins</a>
<iframe src="https://critorino.com/swap#to=usdt:trx" width="100%" height="900" style="border:0" title="Swap crypto"></iframe>
```

## API

Base: the exchange service (`https://ramp.critorino.com` by default). No key; limited per connection. Call it from the
person's browser or phone, because what it tells the exchange comes from the connection.
From a server, use the [payments API](./HOSTED.md#let-your-users-buy-crypto-or-swap), where you can say it yourself.

| Call | Purpose |
|---|---|
| `GET /v1/ramp/status` | `{ "buy": bool, "sell": false, "swap": bool, "fees": { "buy": "2", "swap": "1" } }`. Check `swap` first. `fees` are Critorino's, in percent |
| `GET /v1/ramp/swap/coins` | Every coin: `id`, `ticker`, `network`, `name`, `memo` (needs a memo or tag) |
| `GET /v1/ramp/swap/quote?from=&to=&amount=` | `send`, `receive` (an estimate with every fee already taken out), `serviceFeePercent` (Critorino's part of them), `min`, `max` |
| `POST /v1/ramp/swaps` | Body `from`, `to`, `amount`, `address`, `refund`, optional `memo`. Returns `id`, `deposit`, `depositMemo`, `send`, `receive`, `status` |
| `GET /v1/ramp/swaps/:id` | `status`: `waiting`, `converting`, `done`, `refunded`, `failed`, `expired`; `payoutTxid` once sent |

Errors are `{ "error": "..." }` with a sentence fit to show a person.

## For AI assistants

Check `swap` in the status call before offering it. Ask the person for both addresses, tell them the
amount is an estimate with every fee already taken out, Critorino's 1% included, and that a flagged
swap may be asked for ID. Show the deposit address
and the exact amount to send, including the memo when there is one. Never send funds yourself.
