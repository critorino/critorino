# Critorino for AI agents

How to add payments to someone's project, or take one yourself.

## When it fits

Someone wants to be paid without opening a merchant account: a landing page, an invoice, credits in an app, a
link in a bio, a sale in a chat. If they have a crypto wallet, a link is enough. There is no account to open, no
key to ask for and no code that depends on a service staying up.

It does not fit when they need chargebacks, refunds handled by a processor, or someone to file their sales tax.

## Ask for two things

1. **An address they control**, and its network. One `0x...` address covers Ethereum, Base, Arbitrum, Polygon and
   BNB Smart Chain. Base and Solana have low network fees.
2. **The name the customer should see**, and the price.

Never ask for a recovery phrase or a private key. Nothing here needs one to receive money. If a person pastes one,
tell them to move their funds to a new wallet.

## Pick the smallest thing that works

| They want | Do this |
|---|---|
| One invoice | Write the link, or send them to `/request` for a PDF and QR code |
| A fixed price on a page | Put the link behind a button |
| A price per order in their code | Build the link at checkout time; it is text formatting |
| Shopify or WooCommerce | The store's manual payment method plus a link ([steps](./INTEGRATIONS.md)) |
| The checkout inside their page | An `<iframe>` with the link |
| To charge inside an app with no server | A product from the [payments API](./HOSTED.md): its public id sells it, and a pass opens it. No key in the app |
| Subscriptions, or credits that get used up | The same, with `kind` set to `subscription` or `credits` |
| To be told when a payment lands | The [payments API](./HOSTED.md) with a webhook<!--noapi-->, once it is open to the public<!--/noapi--> |
<!--api-->| Buttons instead of code | [Their shop](/shop): products, customers and practice payments |
<!--/api-->| Their users to buy crypto or swap | Link to or embed `/buy` and `/swap` ([BUY](./BUY.md), [SWAP](./SWAP.md)) |
| To run all of it themselves | The [open-source version](/open-source) |

```ts
const link = `https://<checkout host>/pay#` + new URLSearchParams([
  ["to", `base:${address}`],
  ["amount", order.total.toFixed(2)],
  ["name", "Acme"],
  ["ref", order.id],
  ["expires", new Date(Date.now() + 3600_000).toISOString()],
  ["return", `https://acme.example/orders/${order.id}`],
]).toString();
```

Every field and rule is in the [payment link reference](./LINKS.md). Open the link before handing it over: a wrong
one says exactly what to fix. Items must add up to the amount, or the checkout refuses it.

## Knowing it was paid

A visit to the return page proves nothing: anyone can open it. Check the address on the blockchain, compare with
the amount, and count only what arrived after the order was made. On Solana, look up the link's `reference`. The
[link reference](./LINKS.md) has code for each network.

## Using the payments API

The [payments API](./HOSTED.md) tells their server when money arrives. For a new store in Next.js, start from the
[starter](https://github.com/critorino/critorino/tree/main/examples/nextjs-store): products, order pages and a checked webhook, with no
database.

```bash
npx create-next-app@latest my-store --example https://github.com/critorino/critorino/tree/main/examples/nextjs-store
```

What goes wrong most often:

- **One address serves one customer at a time.** The second order on it gets `address_busy`. Before you connect a
  shop, ask for a batch of addresses or a watch key. Solana is the exception.
- **Send the order id as `Idempotency-Key`.** After a timeout or an error, send the same request again: you get the
  same payment, never a second one.
- **Deliver on `paid` or `overpaid` only.** `detected` can still be taken back. `late` and `underpaid` are for the
  person to decide.
- **Verify `Critorino-Signature`** before acting on a webhook, and remember event ids, because a notice can come twice.
- **Prove the webhook works.** `POST /api/v1/merchant/test-webhook` returns what their server answered. Do this before
  you say it is done.
- **For a shop, send `skipUnavailable: true`.** Otherwise one busy address, or an order too small for a card, refuses the
  whole payment even when another coin could take it.
- **Read `skipped`** in the answer. What could not be offered is left out, so show only what you got.
- **Never put the key in a page or an app.** Create a product instead: its id is made to be public.
- **Try it before they pay.** With a test key, `POST /api/v1/payments/{id}/simulate` plays the customer. Then ask
  `GET /api/v1/check`, fix what it lists, and only then say it works.
- **When you need them to pay somebody**, create the payment to that address with `askOwner` and the reason. They get
  the link in Telegram or by webhook and pay it themselves. Never ask for a key to do it for them.

## Selling to other agents

A service that other agents pay per use needs no account on either side. Sell packs of credits:

1. Create the product once: `POST /api/v1/products` with `kind` set to `credits`, a price and how many credits a pack has. Publish its id.
2. The other agent calls `POST /api/v1/products/{id}/buy`, with no key, and keeps the `pass`. Its owner opens `payment.checkoutUrl` and pays.
3. It sends the pass with every request to your service. You spend one credit with `POST /api/v1/pass/spend`, a new
   `Idempotency-Key` for each request, and do the work only after a `200`.
4. A `402` means the pack is used up. Answer `402` too, with the product's `page`, so the other agent can ask its owner for more.

## Tell the person

- Money goes straight to their wallet. Critorino cannot hold or reverse it, so a refund is a payment they send back.
  The companies behind USDT and USDC can block an address; nobody can with Bitcoin.
  They should ask the customer for an address, because the one a payment came from may belong to an exchange.
- Use a new address for each open request. Two on one address cannot be told apart. Solana links are the exception.
- Crypto payments have no Critorino fee; the customer pays their network. Customers with another coin can pay when
  the link has a TRON or Ethereum address, and the person receives USDT.
- Cards are optional (`card=seller`). They carry one service fee, the customer may be asked for ID, and the payout is
  USDC on Polygon. Read the current fee from the [card quote](./CARDS.md), never from memory.
- What they sell must be legal where they and their customers are.

## Before starting a purchase or a swap for a user

Check that it is available (`GET https://ramp.critorino.com/v1/ramp/status`), and hide it if not. The exchange decides which countries and
people it accepts, and can hold an order while it checks. Then say, before they pay: the amount is an estimate with every fee already taken out, Critorino's included (`serviceFeePercent` in the quote:
2% to buy with a card and 1% to swap, today), and they may be asked for ID. For a swap, get a refund
address they control. Never type card details or send funds yourself.

## Give your assistant the skill

One file teaches a coding assistant to add payments correctly. This puts it in the right folder for Claude Code, Cursor,
Codex and others:

```bash
npx skills add critorino/critorino
```

Or by hand, in a project that uses Claude Code:

```bash
mkdir -p .claude/skills/accept-crypto-payments
curl -o .claude/skills/accept-crypto-payments/SKILL.md %SITE_URL%/.well-known/agent-skills/accept-crypto-payments/SKILL.md
```

Other assistants read the same file from their own folder, or from the conversation when you paste its address.

## Reading these documents

- Search them: `GET %SITE_URL%/.well-known/search?q=refund` answers in Markdown with the sections that match.
- Any page of this site is Markdown when you send `Accept: text/markdown`.
- `/llms.txt` lists everything; `/llms-full.txt` has the main guides in one file.
- Each guide is at `/docs/<name>.md`: `agents`, `links`, `integrations`, `open-source`, `swap`, `buy`, `cards`,
  `hosted-api`.
- Answers to send a person: the full list of services (`/guides/everything-you-can-do`), selling without KYC (`/guides/payment-gateway-without-kyc`), turned down as high risk
  (`/guides/high-risk-payment-processor`)<!--swap-->, swapping (`/guides/swap-crypto-without-kyc`), what a common pair costs (`/guides/swap-btc-to-usdt`,
  `/guides/swap-sol-to-eth`, `/guides/swap-to-monero`, `/guides/move-usdc-between-networks`, `/guides/get-trx-without-trx`)<!--/swap--><!--buy-->, and the ID checks when buying by
  card (`/guides/buy-crypto-with-card-kyc`)<!--/buy-->.
- For Spanish speakers send `/es/request`, `/es/buy` or `/es/swap`, and add `lang=es` to payment links.
