# Payment links

A Critorino payment link is a URL that carries the whole payment request. There is no account, no
API key and no server call to make one: you write the URL, and the checkout page reads it in the
customer's browser, shows the amount, and watches the blockchain until the payment arrives.

```
https://<checkout host>/pay#to=base:0xYourAddress&amount=25.00&name=Your%20Shop
```

Everything after `#` is the request. Browsers never send that part to a server, so the host serving
the page does not see the order, the addresses or the amount.

## The fastest way

1. Take a receiving address from a wallet you control.
2. Build the link: `https://<checkout host>/pay#to=<network>:<address>&amount=<amount>&name=<payee>`.
3. Send the link to the customer, or show it as a QR code.

The customer opens it, picks a coin, pays from their wallet, and the page confirms the payment from
the chain. The funds go straight to your address.

## Ways to add it to your site

Easiest first. None of them needs an account.

| Way | Effort | Best for | What you do |
|---|---|---|---|
| Payment link | No code, 2 minutes | Invoices, chats, social posts | Fill in the request page, or write the URL as above, and send it |
| Pay button | Paste HTML, 5 minutes | Static sites, landing pages | Copy the button from the request page's Share menu and paste it into your page |
| Checkout on your page | Paste HTML, 10 minutes | Shops that keep customers on site | Copy the embed code from the same menu; the checkout runs in a frame |
| Your AI assistant | One sentence | Anyone building with an assistant | Tell it: "Read <checkout host>/llms-full.txt and add Critorino payment links to my checkout" |
| Your own code | A few lines, no key | Custom apps, SaaS, agents | Build the URL in any language (see "Building links in code") and confirm on chain |
| Hosted API and webhooks | A key, no account | Apps that want a callback, cards, card purchases or swaps | See the [payments API](./HOSTED.md) |
| Store plugin | Install | WooCommerce, with the payments API | <!--api-->Available ([steps](/integrations#4-store-platforms))<!--/api--><!--noapi-->Built, opens with the API<!--/noapi--> |

The pay button is an ordinary link with inline styles:

```html
<a href="https://<checkout host>/pay#to=base:0xYourAddress&amp;amount=25.00&amp;name=Your%20Shop"
   target="_blank" rel="noopener"
   style="display:inline-block;padding:12px 22px;border-radius:999px;background:#111510;color:#cbfa47;font:600 16px/1.2 system-ui,sans-serif;text-decoration:none">Pay $25.00</a>
```

The embedded checkout is a frame of the same link:

```html
<iframe src="https://<checkout host>/pay#to=base:0xYourAddress&amp;amount=25.00&amp;name=Your%20Shop"
        title="Payment to Your Shop" allow="clipboard-write" loading="lazy"
        style="display:block;width:100%;max-width:480px;height:780px;border:0;border-radius:16px"></iframe>
```

Inside a frame, the card provider's page and your `return` page open at the top level, as they must.
Neither snippet loads a script or sets a cookie.

## Fields

Write the fields as a URL query string after `#`, and percent-encode values (`%20` for a space,
`%26` for `&`). Item names may contain `|`: the last two `|` separate the quantity and the price.

| Field | Required | Example | Meaning |
|---|---|---|---|
| `to` | yes, once per network | `to=base:0x92...eADA` | `network:address`. Networks: `bitcoin`, `ethereum`, `base`, `arbitrum`, `polygon`, `tron`, `bsc`, `solana`, `monero` (also `btc`, `eth`, `arb`, `pol`, `matic`, `trx`, `bnb`, `sol`, `xmr`) |
| `amount` | yes | `amount=25.00` | The price. Dollars by default, at most 2 decimals |
| `name` | yes | `name=Ana%20Studio` | Who is being paid. Up to 80 characters |
| `currency` | no | `currency=USDC` | `USD` (default) or `BTC`, `ETH`, `USDC`, `USDT`. A coin currency makes the customer pay exactly that many coins, and only that coin |
| `coin` | no | `coin=USDT` | Accept only this coin (the dollar amount is converted at the live price) |
| `network` | no | `network=tron` | Accept the pinned coin only on this network. Needs `coin` or a coin `currency` |
| `ref` | no | `ref=INV-1001` | Your order reference: letters, digits and dashes, up to 40. Without it, a reference is derived from the link, so the same link always shows the same reference |
| `expires` | no | `expires=2030-01-31T18:00:00Z` | Deadline, as ISO 8601 with a time, or epoch milliseconds. Without a time zone it is UTC. After it the checkout refuses payment. Without it the link does not expire |
| `title` | no | `title=Logo%20design` | What the payment is for, up to 120 characters |
| `note` | no | `note=Thanks!` | A note to the customer, up to 500 characters |
| `image` | no | `image=https://cdn.example.com/p.jpg` | A product image. https only. It loads from that host in the customer's browser |
| `item` | no, repeatable | `item=Mug\|2\|20.00` | `name\|quantity\|unit price`, in the request currency. Up to 25. Long links (roughly over 2,000 characters) still work but get no QR code |
| `shipping`, `tax`, `discount` | no | `shipping=7.50` | Added to (or, for `discount`, taken off) the items. Need at least one `item` |
| `return` | no | `return=https://shop.example.com/thanks?order=1042` | Where the "Return to the store" button goes after payment. http or https. The checkout adds nothing to it, so put your own order id in it. A visit to it is not proof of payment |
| `lang` | no | `lang=es` | Customer language: `en` or `es`. Default: the customer's browser |
| `local` | no | `local=195.000%20COP` | The price in the customer's currency, shown but never charged |
| `env` | no | `env=testnet` | `mainnet` (default) or `testnet` |
| `swap` | no | `swap=off` | Customers may pay with other coins, converted to USDT for you, whenever the link has a TRON or Ethereum address. `on` (the default) or `off`. See "Paying with another coin" below |
| `card` | no | `card=customer` | Also accept debit and credit cards, paid out to your `to=polygon:` address in USDC. `seller` (the default choice: you cover the service fee) or `customer` (they do). Needs a Polygon address and a dollar or USDC amount. See "Card payments" below |
| `reference` | no | `reference=<base58 key>` | Solana only. The Solana Pay reference to put in the customer's transfer, so your own code can find it with `getSignaturesForAddress`. Without it, the checkout uses one derived from the link, the same on every visit |

Rules the checkout enforces, so a link that breaks them shows an error instead of a payment page:

- **Items must add up.** The sum of `quantity x unit price`, plus `shipping` and `tax`, minus
  `discount`, must equal `amount` exactly. A link whose summary disagrees with its amount is refused.
- **Addresses are checked.** EVM addresses must pass their checksum (all-lowercase is accepted and
  corrected), TRON addresses their Base58 checksum, and Bitcoin addresses must belong to the network
  in `env`. A typo stops the page; it never shows a wrong address.
- **Unknown fields are refused**, and a field given twice is refused. `amout=5` fails loudly rather
  than being ignored.
- **The coin must be reachable.** `currency=BTC` with no `to=bitcoin:` address is refused.

## What can be paid where

| Coin | Networks |
|---|---|
| BTC | Bitcoin |
| ETH | Ethereum |
| BNB | BNB Smart Chain (`network=bsc`) |
| SOL | Solana |
| USDC | Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain, Solana |
| USDT | Ethereum, TRON, BNB Smart Chain, Solana |
| XMR | Monero |

USDC and USDT on BNB Smart Chain are the Binance-Peg tokens, with 18 decimals; the checkout asks
wallets for the right units. On BNB Smart Chain's testnet only BNB is offered.

On Solana the checkout shows a Solana Pay code (`solana:` with the amount, token, a reference and
your name), which Phantom, Solflare and most Solana wallets read in full. It confirms the payment by
finding the reference on chain and reading what the transfer moved to your address, so a payment is
recognised even if the address already held funds. Testnet means Solana Devnet, where only SOL and
USDC exist. Use a wallet address: token-account addresses and the common program addresses are refused.

On Monero nobody but the receiver can see a payment, so the checkout cannot confirm it by itself and says so. The
seller sees it in their Monero wallet, or in the console, which reads it with the wallet's view key. A customer who
wants to can paste the transaction ID and transaction key from their wallet, and the page checks that proof. Use a
different subaddress for each request. The payments API does not accept Monero.

One EVM address works on Ethereum, Base, Arbitrum, Polygon and BNB Smart Chain; list it once per network you want to
accept. The customer chooses among every coin and network your `to` fields make possible, unless you
pin them with `coin` and `network`.

## Examples

A $45 order with a summary, accepted in any coin on Base or Bitcoin:

```
/pay#to=base:0x927FcC1d1860E22448E7031cd74D47695178eADA&to=bitcoin:bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq&amount=45.00&name=Ana%20Ceramics&title=Two%20mugs&item=Glazed%20mug|2|20.00&shipping=7.50&discount=2.50&ref=INV-1001
```

Exactly 25 USDC, on Base only. Add `expires` to give it a deadline:

```
/pay#to=base:0x927FcC1d1860E22448E7031cd74D47695178eADA&amount=25&currency=USDC&network=base&name=API%20credits
```

A test-network link for trying the flow without real money:

```
/pay#to=base:0x927FcC1d1860E22448E7031cd74D47695178eADA&amount=1&name=Test&env=testnet
```

## Card payments

Add `card=seller` or `card=customer` and the checkout offers **Card** next to the coins. Sites that
switch card payments off (`CRITORINO_CARD_API=off`) do not show the Card choice, and the link works
with crypto as before.

- **Who processes the card.** A licensed card provider, through Critorino's card service. The customer pays
  on the provider's page and the provider converts the payment to USDC, which goes straight to your
  Polygon address. Nobody holds the money in between.
- **Fees.** One service fee, between 5% and 10% and currently 6%, covers card processing and
  Critorino. The payment itself splits it off, so nobody invoices you. The card provider has its
  own fee, usually 3.5% to 7%, shown on its page before the customer pays. Some add it to the total and
  others take it out, and then that much less reaches you. The checkout shows the
  card total and who covers the fee before the customer leaves, with the percentage when it is the
  customer. The card service's quote returns the exact figure (`docs/api/CARDS.md`).
- **Who pays the fee.** `card=seller` is the default: the customer pays your price and you receive
  it minus the service fee. `card=customer` raises the card total so that the service fee does not come out of your price.
  A higher total at the last step makes some customers give up, so use it only if you tell them
  before they reach the checkout.
- **Identity checks fall on the customer, not on you.** The card provider may ask the customer for
  a photo ID or passport, a selfie, proof of address or a national ID or tax number, and may check
  that the cardholder's name and billing address match the card. What is asked depends on the
  provider, the country and the amount. You and Critorino never see those documents. You open no
  account and give no ID.
- **Limits.** From $2 to $10,000 per payment. The minimum depends on the customer's country, because each card provider has its own (from $2 up to $20 or more); below it, choosing Card shows the minimum and the customer can pay with crypto instead. No chargebacks
  reach you, because the payout is a blockchain transfer; refunds are a payment you send back.
- **Confirmation.** The checkout follows the card payment until the provider reports it, and also
  checks the blockchain, so a lost notification does not leave a paid order looking unpaid.

The [card service](./CARDS.md) has the details for people building their own page.

## Paying with another coin

When a link has a TRON or Ethereum address, the checkout also offers **Another coin**. A customer
who holds Bitcoin, Monero, Litecoin or another listed coin picks it, gets a price, gives a refund
address for their own coin, and sends to a one-time deposit address from any wallet or exchange. A
conversion service changes it into USDT and sends it to your address. You need to do nothing.

- **What you receive.** USDT on TRON or Ethereum, at least the amount the link asks for. Nothing
  else about the link changes, and the direct coins stay on offer.
- **Fees.** The customer's amount includes the conversion's costs. You pay nothing. Critorino's part,
  0.5% to 1% of the payment, is inside that amount and never comes out of yours. Part of the cost is flat, a few dollars, so small
  payments cost more in proportion. Add an Ethereum address (`0x`) too, and customers with USDC or USDT on Ethereum,
  Base, Arbitrum, Polygon or BNB pay you directly, with no conversion.
- **Custody.** The conversion service holds the customer's coins for the minutes a conversion
  takes, then pays you directly. Critorino holds nothing. If the conversion fails, the coins go
  back to the customer's refund address.
- **Identity checks.** Most conversions need no account and no ID. The conversion service screens
  every transaction; if its checks flag one, it may ask the customer for a photo ID, a selfie or the
  source of funds before finishing, and the coins wait or go back to the refund address. The
  checkout tells the customer this before they send. You, the seller, are never asked for anything.
- **Limits.** Up to $5,000 per payment. Not offered on testnet links.
- **Confirmation.** The checkout shows "Payment received" when the conversion service reports
  that it paid you, with the payout transaction. Confirm it the same way as any payment: your
  address received the USDT (see below).
- **Switching it off.** Add `swap=off` to a link (or untick "Accept other coins too, such as Bitcoin, Monero or Litecoin" on the
  request page). Sites that set `CRITORINO_SWAP_API=off` never offer it.

### The conversion API

The checkout uses a small public API at `https://swap.critorino.com`, and you or your agent can call
it directly: no key, no account, CORS open. Amounts the merchant receives are in the coin's smallest
unit (USDT has 6 decimals).

| Call | What it does |
|---|---|
| `GET /v1/swap/coins` | Coins a customer can pay with (`coins[]`: `id`, `name`, `ticker`, `network`, `minutes`: how long the deposit address lasts, or `null` until one is created) and the payouts on offer (`outputs`, as in `TRON:USDT`) |
| `GET /v1/swap/quote?from=<id>&network=TRON&coin=USDT&amount=25000000` | How much of coin `from` to send so the merchant receives that amount: `{ from, pay, receive, coin, network }` |
| `POST /v1/swap/sessions` | Start one. Body: `{ "from", "network", "coin", "amount", "payout", "refund" }`. `payout` is the merchant's address; `refund` is an address for the coin being sent. Answers `201` with `id`, `pay`, `depositAddress`, `paymentUri` (may be empty: show the address instead) and `expiresAt` |
| `GET /v1/swap/sessions/<id>` | Follow it: `status` is `waiting`, `confirming`, `sending`, `done`, `expired`, `refunded` or `problem`; when done, `payoutTxid` and `explorer` |

Rules: a refund address is required; the deposit must arrive before `expiresAt`; up to $5,000 a
conversion; poll no more than every 30 seconds; starts are rate-limited per connection. Errors come
back as `{ "error": "<plain sentence>" }`. As with any payment, the merchant confirms by seeing the
USDT arrive at their address, not by trusting the status alone.

## Knowing that you were paid

The checkout watches the address from the customer's browser and shows "Payment received" once at least 99.9% of the amount has arrived, which absorbs wallets that round the last digit. Anything less
is shown as a partial payment with the remainder still due.

That screen is for the customer. **Your own code must not trust it**, and must not trust a visit
to your `return` page either: anyone can open that URL. Confirm the payment on the chain.

### Confirm it in your own code

1. Give every request its own address. Two open requests on one address cannot be told apart.
2. Before you send the link, read the address's balance and keep it.
3. To check, read it again. The difference is what this request received. Compare it with the
   amount the customer was asked for (for dollar prices, use the coin amount shown at checkout or
   price in a coin with `currency=USDC`).

These are the public endpoints the checkout itself reads. Any node or explorer API works too.

| Network | Read | What to compare |
|---|---|---|
| Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain: native coin | JSON-RPC `eth_getBalance` | wei (18 decimals) |
| Same networks: USDC or USDT | JSON-RPC `eth_call` to the token contract, `balanceOf(address)` | 6 decimals, except 18 on BNB Smart Chain |
| Bitcoin | `GET https://mempool.space/api/address/<address>` | `chain_stats.funded_txo_sum` (confirmed) plus `mempool_stats.funded_txo_sum` (unconfirmed), in satoshis |
| TRON | `GET https://api.trongrid.io/v1/accounts/<address>` | `data[0].balance` (TRX, 6 decimals) or the USDT contract's entry in `data[0].trc20` |
| Solana | JSON-RPC `getSignaturesForAddress` on the link's `reference` key | Each signature is a transaction that carried your reference; read it with `getTransaction` to see what reached your address |
| Monero | Your wallet's view key, with a Monero wallet or `monero-wallet-rpc` | Nothing about it can be read from the address alone |

USDC on Base, for example (`0x70a08231` is `balanceOf`, followed by the address padded to 32
bytes):

```bash
curl -s https://base-rpc.publicnode.com -H 'content-type: application/json' --data-raw \
  '{"jsonrpc":"2.0","id":1,"method":"eth_call","params":[{"to":"0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913","data":"0x70a08231000000000000000000000000927fcc1d1860e22448e7031cd74d47695178eada"},"latest"]}'
```

Token contracts for every network are in `packages/core/src/networks.ts`. On Solana, give each
link its own `reference` so your code can find the payment without comparing balances.

If you would rather be told than ask: self-hosting adds a console that tracks every request, and the
[payments API](./HOSTED.md) watches addresses and sends webhooks.

### Two practical rules

- **Dollar-priced requests are converted when the customer opens the link**, and the quote holds for
  15 minutes. Price in a coin (`currency=USDC`) when you need an exact coin amount.
- **Bitcoin is final only after confirmations.** The checkout counts an unconfirmed payment as
  received so the customer is not left waiting; wait for at least one confirmation before you ship.

## Building links in code

The link is a URL-encoded query string after `#`, so any language's encoder works. Keep `|` in
`item` values readable or encoded; both are accepted.

TypeScript or JavaScript:

```ts
function paymentLink(host: string, fields: [string, string][]): string {
  return `${host}/pay#${new URLSearchParams(fields).toString()}`;
}

paymentLink("https://critorino.com", [
  ["to", "base:0x927FcC1d1860E22448E7031cd74D47695178eADA"],
  ["amount", "45.00"],
  ["name", "Ana Ceramics"],
  ["item", "Glazed mug|2|20.00"],
  ["shipping", "7.50"],
  ["discount", "2.50"],
  ["ref", "ORDER-1042"],
  ["return", "https://shop.example.com/thanks?order=1042"],
]);
```

Python:

```python
from urllib.parse import urlencode

def payment_link(host, fields):
    return f"{host}/pay#{urlencode(fields)}"
```

Use a list of pairs, not a dictionary, when a field repeats (`to`, `item`).

**Check a link before you send it** by opening it: a broken link shows the reason instead of a
payment page. In a clone of this repository, `decodeLink` from `packages/core/src/readable-link.ts`
checks the fields and totals, and `checkAddresses` from `packages/chains/src/addresses.ts` checks
the addresses, which is what the checkout runs.

## The encoded form

Links made by the request page and the console use a compact encoded form, `/pay#eyJ2Ijoy...`:
base64url of a JSON object. It follows exactly the same rules. You never need to produce it; the
readable form above is accepted everywhere the encoded one is. The JSON fields are documented in
`docs/core/payment-links.md` for anyone building a client.

## Where to point links

- **A hosted checkout**: the `/pay` page of any Critorino deployment, including the public one.
- **Your own**: deploy this repository (see `docs/DEPLOYMENT.md`). The checkout is static files plus
  an optional small server for prices and short links; it runs on a VPS, Cloudflare Pages or any
  static host.

The page that serves the checkout never receives the request: it is in the URL fragment. It does
serve the page and, unless you self-host, the price feed.

## Making links without writing them

`/request` on any deployment is a form that builds the same link, with a live preview of what the
customer will see, and offers it as a link, QR code, PDF or web page. It stores nothing; the link is
the only copy.
