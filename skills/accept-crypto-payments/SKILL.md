---
name: accept-crypto-payments
description: Add crypto payments to a site, app, invoice or chat with a payment link that needs no account, API key or KYC for the seller. Use when someone asks to accept Bitcoin, Ethereum, Solana, USDC or USDT, to get paid without Stripe, to charge a subscription or sell credits in an app with no server, to add a pay button or embedded checkout, to take card payments that settle in USDC, or to be told by webhook when a crypto payment arrives.
license: MIT
---

# Accept crypto payments

A Critorino payment link holds the whole order in the URL. The customer pays from their own wallet straight to the
seller's address, and the page confirms it from the blockchain. Making a link is text formatting: no account, no key,
no request to any server.

## 1. Ask the person for two things

- **An address they control, and its network.** One `0x...` address works on Ethereum, Base, Arbitrum, Polygon and
  BNB Smart Chain. Base and Solana have low network fees.
- **The name customers should see, and the price.**

Never ask for a recovery phrase or private key. If someone pastes one, tell them to move their funds to a new wallet.

## 2. Make the link

```ts
const link = "https://critorino.com/pay#" + new URLSearchParams([
  ["to", `base:${address}`],            // repeat "to" for more networks
  ["amount", total.toFixed(2)],         // US dollars unless "currency" says otherwise
  ["name", "Acme"],
  ["ref", orderId],                     // letters, digits and hyphens
  ["expires", new Date(Date.now() + 3_600_000).toISOString()],
  ["return", `https://acme.example/orders/${orderId}`],
]).toString();
```

Networks for `to`: `bitcoin`, `ethereum`, `base`, `arbitrum`, `polygon`, `bsc`, `solana`, `tron`, `monero` (only the seller sees a Monero payment
arrive). Open the link once before you
hand it over: a wrong field is refused with the reason. All fields: https://critorino.com/docs/links.md

## 3. Put it where it belongs

| They want | Use |
|---|---|
| A button on a page | `<a href="LINK">Pay with crypto</a>` |
| The checkout inside their page | `<iframe src="LINK" allow="clipboard-write">` |
| Shopify, WooCommerce or another store | https://critorino.com/docs/integrations.md |
| A subscription, credits or a paid download in an app | A product, step 5 |
| Their server told when money arrives | The payments API: https://critorino.com/docs/hosted-api.md |
| A new store in Next.js | Copy the starter: https://github.com/critorino/critorino/tree/main/examples/nextjs-store |
| To run everything themselves | https://critorino.com/docs/open-source.md |

## 4. Know when it was paid

The return page proves nothing, because anyone can open it. Read the address on the blockchain, count only what arrived
after the order was made, and compare it with the amount. Code for each network is in the link reference. On Solana,
look up the link's `reference`.

Use a new address for each open order: two on one address cannot be told apart. Solana links are the exception.

## 5. Sell inside an app, with no server and no key

First `GET https://api.critorino.com/api/v1/health`. If it does not answer `"ok": true`, the payments API is not open: use a plain link.

The person creates a product at https://critorino.com/shop (a practice shop first) and gives you its public id. The app needs three calls,
none with a key:

1. `POST https://api.critorino.com/api/v1/products/{id}/buy` with `{"returnUrl"}` returns `pass` and `payment.checkoutUrl`. Save the
   pass, then open the checkout. To renew or buy more, send the old pass in the body.
2. `GET https://api.critorino.com/api/v1/pass` with `Authorization: Bearer <pass>`. Open the paid part only while `paid` is true.
3. Credits: `POST https://api.critorino.com/api/v1/pass/spend` with a new `Idempotency-Key` for each use. Work only after a 200.

Never put a `crt_` key in a page or an app. Content the browser already has can be found, so keep it on a server or in the product's
`delivers` text. Test with "Pretend it is paid" in the practice shop before you say it works.

## 6. Say this before they go live

- Crypto payments carry no Critorino fee. The customer pays their network's fee.
- Nobody can reverse a payment. A refund is a payment the seller sends, to an address the customer gives them.
- Cards are optional (`card=seller`). They carry one service fee, and the card provider may ask the **customer** for
  ID. Read the current fee before quoting it: https://critorino.com/docs/fees-and-limits.md
- What they sell must be legal where they and their customers are.

Longer guide for agents: https://critorino.com/docs/agents.md
