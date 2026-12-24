# Card service

The checkout's **Card** option talks to a small hosted service. This file is its contract: what the
checkout and request page call, and what they get back. You do not need it to take card payments;
`card=seller` or `card=customer` in a link is enough. It is here for people building their own
front end and for agents that want to show the card total before sending a link.

Every copy of Critorino, self-hosted or not, uses Critorino's card service at
`https://card.critorino.com` unless whoever runs it sets `CRITORINO_CARD_API=off` (no Card option) or
points it at another https address. The server repeats the address in `/api/config` as `cardApi`.

The service is operated by Critorino and is not part of this repository. It holds no key that can
move money: each card payment gets a one-time deposit address, and the payout and the service fee
leave it directly.

## Quote

```
GET {cardApi}/v1/card/quote?amount=45.00&payer=c
```

`payer` is `m` (the seller covers the service fee, the default) or `c` (the customer does).

```json
{
  "amount": "45.00",
  "payer": "c",
  "charge": "47.88",
  "merchantReceives": "45.00",
  "currency": "USD",
  "payout": "USDC on Polygon",
  "minimum": "2.00",
  "methods": [
    { "id": "card", "minimum": "2.00", "available": true, "email": false },
    { "id": "applepay", "minimum": "10.00", "available": true, "email": true },
    { "id": "paypal", "minimum": "5.00", "available": true, "email": false }
  ],
  "fees": [
    { "party": "Service fee", "percent": "6", "note": "Card processing and the site's fee, in one figure." },
    { "party": "Card provider", "percent": "2-5", "note": "Set by the provider and shown on its page before the customer pays. Some add it to the charge..." }
  ],
  "verification": "The card provider may ask the customer to verify their identity before paying: ..."
}
```

`charge` is the total the customer is sent to pay. Some providers add their own fee to it. Others take it out,
and then the seller receives less than `merchantReceives`: between 3.5% and 6.8% less on a payment of $100, on
two providers' pages on 24 December 2026. The service fee is between 5%
and 10%; read it from the quote rather than hard-coding it. Amounts are decimal strings in
dollars, never numbers.

`minimum` is the smallest card payment for this customer. It depends on which card providers are
available in the customer's country, so it can be higher than $2 (often $20). Below it the quote
answers 400 with the minimum in the message; the checkout shows that message and the crypto options stay available. The
customer goes straight to one provider's payment page; there is no list of providers to pick from.

`methods` lists the ways this customer can pay, chosen from their country and the live status of
the providers: `card`, `applepay`, `googlepay`, `paypal`, `venmo`, `cashapp` and, where
enabled, `coinbase`, `robinhood`, `binance`, `blockchaincom`. Each has its own `minimum`;
`available` is false when the amount is below it. `email` says whether to ask the buyer for theirs: when it is
`false`, the provider's own page does. The list changes with the customer's location
and over time, so read it from the quote rather than hard-coding it. Show Apple Pay only on Apple
devices.

## Start a card payment

```
POST {cardApi}/v1/card/sessions
{ "payout": "0xYourPolygonAddress", "amount": "45.00", "payer": "c", "email": "buyer@example.com", "method": "paypal" }
```

`method` is one of the quote's `methods` and defaults to `card`. A method that is not offered to
this customer, or an amount below its minimum, is refused with the reason. Send `email` when the quote asks for it for
that method. It goes to the card provider for the receipt and is not stored by the service. The answer
carries `id`, `checkoutUrl` (open it in the same tab; card providers refuse to run inside a frame),
`depositAddress`, `charge`, `merchantReceives` and `expiresAt`.

## Follow it

```
GET {cardApi}/v1/card/sessions/{id}
```

`status` is `created`, `paid`, `underpaid` or `expired` (not paid within 24 hours). `received` is the
USDC that reached the deposit address and `txid` the Polygon transaction. `paid` means that `charge` arrived, less what
a provider may keep: up to 9%, or $3.50 on small payments. Some providers let the buyer change the amount on their page, so check
the status and never assume that a visit to it paid the whole order.

## Errors

Every error is JSON `{ "error": "<sentence to show a person>" }`. `400` for bad input, `429` when one
connection starts too many payments, `502` when the card provider does not answer, `503` when card
payments are paused or not configured. A `503` on the quote means: do not offer cards right now.
