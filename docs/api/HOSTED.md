# Payments API

One key and no account. Take crypto and card payments, sell subscriptions and credits, get a webhook when money
arrives, and let your users buy or swap coins. The money goes straight to your own addresses.

<!--noapi-->**Status: in development.** It is not open to the public yet.

<!--/noapi-->What your app can do with one key:

| | What your app gets | What it costs |
|---|---|---|
| Crypto payments | Paid straight to your own addresses, confirmed on the blockchain | Free, within fair-use limits |
| Card payments | Customers pay by card, you receive USDC on Polygon | 6% per card payment, plus the card provider's own fee |
| Products, subscriptions, credits | A fixed price, a page that sells it, and an answer to "has this person paid?" | Free, [up to 10 customers](#limits-and-licenses) with subscriptions or credits |
| Card purchases | Your users buy crypto with a card, delivered to their own wallet | 2%, already inside the amount the buyer sees |
| Swaps | Your users change one coin for another | 1%, already inside the amount the user sees |

The API never holds your money and never asks for a private key or recovery phrase. It reports by
webhook, by an events feed and over MCP. Payment links ([LINKS.md](./LINKS.md)) need no API at all;
use this when your server or agent needs to know what happened.

<!--api-->Everything here also has buttons: the same key opens [your shop](/shop), a page for people who do not write code.

<!--/api-->## What Critorino charges

No monthly fee, no setup fee and no charge for a key. This is every fee there is, today:

| | Critorino's fee | Who pays it | What else it costs |
|---|---|---|---|
| Crypto payment, in a coin you accept | **0%** | Nobody | The customer's own network fee |
| Crypto payment, in [another coin](#create-a-payment) | **0.5% to 1%** of the payment | The customer, inside the amount they see | The exchange's cost, inside the same amount. You receive your full price |
| Card payment | **6%** of the card total, card processing included. It is always between 5% and 10% | You with `"card": "seller"`, the customer with `"card": "customer"` | The card provider's own fee, usually 3.5% to 7%. Some providers add it to what the customer pays, others take it out, and then less reaches you |
| Your user buys crypto with a card | **2%**, taken after the card provider's fee | The buyer, inside the estimate | The card provider's, the exchange's and the network's fees, inside the estimate |
| Your user swaps coins | **1%** of the amount swapped | Your user, inside the estimate | The exchange's and the network's fees, inside the estimate |
| Products, subscriptions, credits | **0%** | Nobody | Only the fee of the way your customer pays, from the rows above |
| A refund you send | **0%** | Nobody | Your network's fee |
<!--payouts-->| A payout on a later day | **0%** | Nobody | Nothing. We pay the network's fee. It needs a license |
<!--/payouts-->| A [license](#limits-and-licenses), only if you want its extras | **$12** for 1 month, **$29** for 3, **$49** for 6, **$89** for 12 | You, once. Nothing renews | Nothing |

On a $100 sale:

| How your customer pays | They are charged | You receive |
|---|---|---|
| A coin you accept | $100.00, plus their network's fee | $100.00 |
| Card, with `"card": "seller"` | $100.00, plus the card provider's fee | $94.00 in USDC |
| Card, with `"card": "customer"` | $106.39, plus the card provider's fee | $100.00 in USDC |

Some card providers take their fee out of the payment instead of adding it. The customer then pays exactly $100.00 or $106.39,
and you receive less: around $90.70 or $96.50 with a provider that keeps 3.5%, and $87.60 or $93.20 with one that keeps 6.8%.
On a small payment they keep a dollar or more. We saw those figures on two providers' pages on 24 December 2026.

- **Read today's figures instead of hard-coding them.** `GET /api/v1/services` returns `serviceFeePercent` for `crypto`,
  `card`, `purchases` and `swaps`. Every quote also carries its own: `serviceFeePercent` for purchases and swaps, `customerPays`
  and `merchantReceives` for cards.
- **Nothing is added after a quote.** The amount to receive already has every fee taken out. For purchases and swaps it is an
  estimate, because the price is set when the money arrives.
- **Tell your own users.** If your app shows these amounts, say that a service fee is included and let people see how much.
  Our own pages keep it under Details.

## Get a key

No account, email or form. A key costs a little computing work instead, which keeps it free and
hard to farm.

1. `GET /api/v1/keys/challenge` returns `challenge` and `difficulty`.
2. Find a nonce (1 to 32 letters or digits) so that SHA-256 of `challenge + ":" + nonce` starts
   with `difficulty` zero bits.
3. `POST /api/v1/keys` with `{ "mode": "test", "challenge", "nonce" }`. The key is shown once.

`crt_test_` keys watch testnets; `crt_live_` keys watch mainnet. Start with test. Send the key as
`Authorization: Bearer crt_...`. `POST /api/v1/merchant/rotate-key` replaces it;
`DELETE /api/v1/merchant` erases everything stored for it.

## From no key to a paid order, in one file

This gets a practice key, asks for $25, plays the customer and reads the answer. It takes a few seconds and nothing
has to be installed. Save it, run it, then put your own address in it.

With Node 22.18 or newer, Bun or Deno (`first-payment.ts`):

```ts
// From no key to a paid order. Nothing to install and no account: node first-payment.ts (Node 22.18 or newer, Bun or Deno)
import { createHash } from "node:crypto";

const API = `${process.env["CRITORINO_API"] ?? "https://api.critorino.com"}/api/v1`;

async function critorino(path: string, key = "", body?: object, once = "") {
  const answer = await fetch(`${API}/${path}`, {
    method: body ? "POST" : "GET",
    headers: { "content-type": "application/json", ...(key && { authorization: `Bearer ${key}` }), ...(once && { "idempotency-key": once }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const said = await answer.json();
  if (!answer.ok) throw new Error(`${said.error.message} ${said.error.hint ?? ""}`);
  return said;
}

// 1. A key costs your computer a few seconds of work instead of a sign-up. Keep it: it is shown once.
const { challenge, difficulty } = await critorino("keys/challenge");
let nonce = 0;
while (Number(`0x${createHash("sha256").update(`${challenge}:${nonce}`).digest("hex").slice(0, 8)}`) >= 2 ** (32 - difficulty)) nonce += 1;
const { apiKey } = await critorino("keys", "", { mode: "test", challenge, nonce: String(nonce) });
console.log("Your practice key:", apiKey);

// 2. Ask for the money. Put your own address here: that is where it goes.
const payment = await critorino("payments", apiKey, {
  reference: "ORDER-1042",
  amount: "25.00",
  accept: [{ network: "BASE", coin: "USDC", address: "0x927FcC1d1860E22448E7031cd74D47695178eADA" }],
}, "order-1042");
console.log("Send your customer here:", payment.checkoutUrl);

// 3. With a practice key you can play the customer.
await critorino(`payments/${payment.id}/simulate`, apiKey, { as: "paid" });

// 4. Has it been paid? In your app a webhook tells you, so there is no need to keep asking.
const { status } = await critorino(`payments/${payment.id}`, apiKey);
console.log("Status:", status);
```

With Python 3 (`first_payment.py`):

```python
# From no key to a paid order. Nothing to install and no account: python first_payment.py
import hashlib, itertools, json, os, urllib.error, urllib.request

API = os.environ.get("CRITORINO_API", "https://api.critorino.com") + "/api/v1"


def critorino(path, key="", body=None, once=""):
    headers = {"content-type": "application/json", "user-agent": "my-shop/1.0"}
    if key:
        headers["authorization"] = f"Bearer {key}"
    if once:
        headers["idempotency-key"] = once
    data = json.dumps(body).encode() if body else None
    try:
        with urllib.request.urlopen(urllib.request.Request(f"{API}/{path}", data, headers), timeout=30) as answer:
            return json.load(answer)
    except urllib.error.HTTPError as problem:
        said = json.load(problem)["error"]
        raise SystemExit(f"{said['message']} {said.get('hint', '')}")


# 1. A key costs your computer a few seconds of work instead of a sign-up. Keep it: it is shown once.
work = critorino("keys/challenge")
limit = 1 << (256 - work["difficulty"])
nonce = next(str(n) for n in itertools.count() if int.from_bytes(hashlib.sha256(f"{work['challenge']}:{n}".encode()).digest(), "big") < limit)
key = critorino("keys", body={"mode": "test", "challenge": work["challenge"], "nonce": nonce})["apiKey"]
print("Your practice key:", key)

# 2. Ask for the money. Put your own address here: that is where it goes.
payment = critorino("payments", key, {
    "reference": "ORDER-1042",
    "amount": "25.00",
    "accept": [{"network": "BASE", "coin": "USDC", "address": "0x927FcC1d1860E22448E7031cd74D47695178eADA"}],
}, once="order-1042")
print("Send your customer here:", payment["checkoutUrl"])

# 3. With a practice key you can play the customer.
critorino(f"payments/{payment['id']}/simulate", key, {"as": "paid"})

# 4. Has it been paid? In your app a webhook tells you, so there is no need to keep asking.
print("Status:", critorino(f"payments/{payment['id']}", key)["status"])
```

For real payments, ask for the key with `"mode": "live"` once, keep it in your server's settings, and start at step 2.

## Create a payment

```http
POST /api/v1/payments
Authorization: Bearer crt_test_...
Idempotency-Key: order-1042
Content-Type: application/json

{
  "reference": "ORDER-1042",
  "amount": "25.00",
  "currency": "USD",
  "accept": [
    { "network": "BASE", "coin": "USDC", "address": "0xYourAddress" },
    { "network": "BITCOIN", "coin": "BTC", "address": "bc1qYourAddress" }
  ],
  "expiresInMinutes": 60,
  "metadata": { "cartId": "abc" }
}
```

The answer lists each rail with `address`, `amountDue`, `amountDueAtomic` and a `paymentUri` to
put in a QR code. `checkoutUrl` is the page to send a customer to: they choose the coin there, and each has exactly the
amount the API waits for. `checkoutUrls` has one page per coin, if you ask which coin yourself. Dollar amounts are converted when the payment is created and stay fixed until it
expires.

- `Idempotency-Key` is required. Retrying with the same key and body returns the same payment for 24 hours;
  the same key with a different body is refused. After that, a repeated `reference` is refused with
  `duplicate_reference`, so an order is never charged twice.
- `returnUrl` puts a button back to your shop on the checkout page. Opening it proves nothing: deliver when the status
  says `paid`. `language` is `en` or `es`; without it the page follows the customer's browser.
- `dryRun: true` quotes and chooses addresses without saving or reserving anything.
- `conversions` (default `true`): on checkout links with a USDT rail on TRON or Ethereum, customers
  can also pay with Bitcoin, Monero and other coins. Their coin is converted and the USDT arrives
  at the rail's address, where the watcher sees it like any other payment. It costs you nothing;
  send `false` to offer only the coins you listed.
- Coins and networks: BTC on BITCOIN; ETH on ETHEREUM; BNB on BNB; SOL on SOLANA; USDC on
  ETHEREUM, BASE, ARBITRUM, POLYGON, BNB, SOLANA; USDT on ETHEREUM, TRON, BNB, SOLANA.
- **One open payment per address.** Two could not be told apart, so the second is refused with
  `address_busy`. With a single address you can serve one customer at a time on that network: give
  the API more addresses or a watch key ([below](#where-addresses-come-from)). Solana is the
  exception, because each payment there gets its own reference. If you use two keys, give each its own addresses.
- `skipped` in the answer lists pairs this payment does not have, so the sale goes on with the
  others: `network_unavailable` when a network did not answer, `price_unavailable` when no price
  service did, and `amount_too_small` when Bitcoin would refuse the amount. During a price outage
  USDC and USDT keep working at their last price, if that was within 1% of a dollar.
- **`skipUnavailable: true` is what a shop wants.** The payment is made with whatever can be offered now, instead of
  being refused because one address is busy, the amount is too small for a card or the card service does not answer.
  `skipped` then also says `address_busy`, `card_amount` or `card_unavailable`. The two about cards mean that only the
  card option is missing. If nothing is left to offer, the request fails as usual.

## Try it without money

With a test key, one call plays the customer:

```http
POST /api/v1/payments/{id}/simulate
{ "as": "paid" }
```

`as` is `paid` (the default), `overpaid`, `underpaid`, `expired` or `late`. The status, webhooks, events and
whatever the customer bought behave as with real money. Payments made with a test key open on the same checkout,
marked as a test. Live keys are refused with `test_key_required`.

**Before you say it works**, ask `GET /api/v1/check` (MCP `check_setup`). It reads everything the key has set up and
returns `ready` and a list of `findings`, each with the exact change that fixes it: a network with no free
address, a product nobody can pay, a webhook that does not answer.

## Sell products, subscriptions and credits

A product is something you sell at a fixed price. Its id is public: it can only sell that product, at that price, to
your addresses. So an app with no server can sell it with **no key inside the app**.

```http
POST /api/v1/products
Authorization: Bearer crt_test_...

{
  "name": "100 images",
  "price": "5.00",
  "kind": "credits",
  "credits": 100,
  "accept": [{ "network": "BASE", "coin": "USDC" }, { "network": "SOLANA", "coin": "SOL" }],
  "delivers": "Your invitation: https://example.com/invite"
}
```

| `kind` | What a payment gives |
|---|---|
| `once` | The product, for good |
| `subscription` | `months` of access. Customers pay again to renew; nothing is charged by itself |
| `credits` | A pack of `credits` that your app uses up |

The answer has `id` and `page`, a page that sells it as it is. `accept` works as in a payment; leave the address out
to use [stored ones](#where-addresses-come-from). `card` takes cards too. `delivers` is text that only people who
paid can read.

**In an app without a server**, three calls and no key:

| Call | What it does |
|---|---|
| `POST /api/v1/products/{id}/buy` | Starts a sale. Returns `pass` and `payment.checkoutUrl`. Save the pass, then open the checkout |
| `GET /api/v1/pass` with `Authorization: Bearer pass_...` | `paid`, `status`, `until`, `credits`, `delivers`, and `payment` while one is waiting |
| `POST /api/v1/pass/spend` with an `Idempotency-Key` and `{ "credits": 1 }` | Uses credits. The same key never charges twice. `402` means there are not enough |

The pass works like a ticket: whoever holds it has what was bought, on any device. Show customers theirs so they can
keep it. To renew, or to buy more, send the old pass in the body of `buy`. Anything the browser already has can be
found by a curious person, so keep what is worth paying for on a server, or in `delivers`.

**In an app with a server and its own users**, say who the customer is and ask about them:

```http
POST /api/v1/products/{id}/buy
Authorization: Bearer crt_live_...
{ "customer": "user_812" }

GET /api/v1/paid?customer=user_812&product=prd_...
```

`paid` is `true` while any of it is open. `access` lists what they have, with `until`, `credits` and the `id` that
`POST /api/v1/access/{id}/spend` takes. `customer` is your own id for them and is stored encrypted. Only your key can
name a customer, so nobody can ask for somebody else's pass.

- **Events:** `access.granted` when a payment gives or renews something, `access.ending` three days before a
  subscription ends, `access.ended` when it does. Send the customer to the product's `page` or to a new `buy` then.
- **By hand:** `POST /api/v1/access` gives something without a payment. `PATCH /api/v1/access/{id}` changes the date
  or the credits, or closes it with `"revoked": true`, for example after a refund.
- **Change or stop selling:** `PATCH /api/v1/products/{id}`, with `"archived": true` to take it off sale. People who
  bought it keep it.
- **Reminders for the customer:** `POST /api/v1/pass/telegram` with the pass returns a `url` that opens our Telegram
  bot once. It writes to them when the purchase is ready, and three days before a subscription ends. A product's own
  `page` has this as a button.
- **Paying at the same time:** each address serves one customer at a time, and a sale uses whichever networks have a
  free one. If all are waiting, a buyer reads `one_at_a_time` and can try again in a few minutes. Store several
  addresses, connect a watch key, or accept a coin on Solana.

## Accept cards

Add `card` and a Polygon address, with a live key and an amount in USD or USDC:

```json
{
  "reference": "ORDER-1042",
  "amount": "25.00",
  "card": "seller",
  "accept": [
    { "network": "POLYGON", "coin": "USDC", "address": "0xYourAddress" },
    { "network": "BASE", "coin": "USDC", "address": "0xYourAddress" }
  ]
}
```

Send the customer to `checkoutUrl`, which offers Card next to USDC. Nothing else changes: the same
webhook tells you when it is paid.

- **The fee.** The answer's `card` shows `customerPays` and `merchantReceives`. With `seller` you
  cover the 6% service fee; with `customer` it is added to the card total, which can cost you sales, so
  say so before checkout. `GET /api/v1/services` gives the current percentage, and
  [every fee](#what-critorino-charges) is in one table. The card provider shows its own fee on its page
  before the customer pays. `merchantReceives` is what arrives when the provider adds that fee; when it takes
  it out, less does.
- **Identity checks.** The card provider may ask the customer for a photo ID or passport, a selfie,
  proof of address, or a national ID or tax number. You are never asked. Tell customers before they
  pay.
- **The payout.** USDC on Polygon to the address you gave. Use one you control on Polygon: a smart
  contract wallet from another network may not exist there. Direct USDC on Polygon is accepted on
  the same address.
- **Status.** A card payment counts as `paid` once the quoted `merchantReceives` arrives, less what a card
  provider may have kept: up to 9%, or $3.50 on small payments. Some providers let the buyer change the amount on their
  page; if they pay less than that, the payment is `underpaid`. `received` on the Polygon rail is the exact amount. Card payments can be slow, so that
  address is watched for three hours after the deadline, and one that arrives then is `late`.
- **When a card cannot be offered**, because the amount is under the card minimum (`card_amount`) or the card service is
  not answering (`card_unavailable`), the request fails and nothing is created. With `skipUnavailable: true` the payment
  is made without the card, so you keep selling in crypto.

## Let your users buy crypto or swap

Check `GET /api/v1/services` first and hide what is not available. Quotes and coin lists work with
any key; starting one needs a live key and an `Idempotency-Key`.

**The exchange decides whom it accepts.** It checks every order, and can ask for ID, refuse it or hold it while it checks. It also asks us
about the person each order is for: send what you have in `customer`, as `{ "ip", "userAgent", "language", "timeZone" }`, from that person's own connection
and never your server's. Every field is optional. We pass it on and keep none of it. Say so in your own privacy policy.

| Call | What it does |
|---|---|
| `GET /api/v1/purchases/options?currency=USD&search=sol` | Coins a card can buy, and the currencies accepted |
| `GET /api/v1/purchases/quote?coin=sol:sol&amount=100&currency=USD` | `receiveEstimate`, `serviceFeePercent`, limits and `notice` |
| `POST /api/v1/purchases` | `{ coin, amount, currency, address, customer }`. Send the buyer to `checkoutUrl` in a new tab |
| `GET /api/v1/purchases/{id}` | `paying`, `buying`, `done`, `refunded`, `failed`, `expired` |
| `GET /api/v1/swaps/coins?search=btc` | Coins that can be swapped |
| `GET /api/v1/swaps/quote?from=btc:btc&to=sol:sol&amount=0.01` | `receiveEstimate`, `serviceFeePercent`, limits and `notice` |
| `POST /api/v1/swaps` | `{ from, to, amount, address, refund, customer }`. Show the user `deposit.address`, `deposit.memo` and the exact `send` amount |
| `GET /api/v1/swaps/{id}` | `waiting`, `converting`, `done`, `refunded`, `failed`, `expired`, and `payoutTxid` |

Amounts to receive are estimates, not promises, with every fee already taken out: 2% on purchases and 1% on swaps for
Critorino, and the card provider's, the exchange's and the network's. `notice` says what to tell the user before they pay,
including when an ID may be asked for: show it, or say it in your own words. `refund` must be an
address the user controls. Add your own `reference` to find it again. Every change of status arrives
by webhook and in the events feed, as `swap.done` or `purchase.refunded`, so there is no need to
poll. `done` and `refunded` are final. `failed` and `expired` can still become one of those for four days, because an
identity check can take that long and money sent late still arrives: act on the event that comes. `GET /api/v1/swaps` and `GET /api/v1/purchases` list what this key started; other keys cannot read it.

No code at all: link to or embed the ready pages, [BUY.md](./BUY.md) and [SWAP.md](./SWAP.md).

## Where addresses come from

Choose how much the service sees. Per rail, the first that applies is used:

| Option | You send | The service sees |
|---|---|---|
| Per payment | `accept[].address` | Only the addresses in your requests |
| Address batch | `POST /api/v1/addresses` with up to 100 addresses per call; each is used once. `DELETE /api/v1/addresses` removes the unused ones of a network, or only those you list | Only that batch |
| Reusable addresses | The same, with `"reuse": true`; reused once a payment closes | Only those |
| Watch key | `POST /api/v1/watch-keys` with an xpub, zpub or tpub (EVM, BITCOIN, TRON) | **Every address of that account and its whole history.** Check the returned `firstAddress` against your wallet |

- A watch key gives every payment a new address, unpaid ones too. Many wallets stop looking after 20
  unused addresses in a row, so raise that number (the "gap limit") in your wallet, or the wallet may
  not show money that did arrive.
- Do not move money out of an address while it has an open payment. The service follows the balance,
  and a transfer out in the same minute as a payment can hide the payment.

## Statuses

| Status | Meaning |
|---|---|
| `pending` | Nothing has arrived |
| `detected` | Something arrived: part of the amount, or a Bitcoin payment not yet confirmed. Do not deliver yet |
| `paid` | At least 99.9% arrived before the deadline, and it is confirmed |
| `overpaid` | Paid, plus more than 0.1% extra |
| `underpaid` | The deadline passed, or you cancelled, with only part of the amount confirmed |
| `expired` | The deadline passed with nothing |
| `late` | Paid in full within the hour after the deadline, or after you cancelled. The price may have moved; you decide |
| `cancelled` | You closed it before any money arrived. Its address can be used again right away |

The service checks open payments about once a minute, and for an hour after the deadline. A Bitcoin
payment seen in time but still unconfirmed stays `detected` for up to 72 hours, and `watchedUntil`
moves with it. If the sender takes it back before it confirms, the payment returns to `pending`, or to
`expired` after the deadline. An order is called `expired` only after its addresses were read past the
deadline. "Confirmed" means included in a block; for large amounts, wait for more blocks before you deliver.
Status comes from the blockchain; anyone can re-check it there.

`POST /api/v1/payments/{id}/cancel` looks at the addresses once more and refuses with `not_open` if money has
arrived. A customer can still pay in the seconds around a cancellation, so the address stays watched for an
hour, or until another payment uses it, and money that comes is reported as `late` or `underpaid`.

## Hearing about changes

- **Webhooks**: `PATCH /api/v1/merchant` with `{ "webhookUrl": "https://..." }` sets your main address and returns a
  `webhookSecret` once. Every status change is POSTed as an event named after it, such as `payment.detected`,
  `payment.paid` or `payment.expired`, with
  `Critorino-Signature: t=<unix>,v1=<hex>`, where `v1` is HMAC-SHA256 of `t + "." + body` keyed
  with the secret. Reject old timestamps. Anything but 2xx within 10 seconds is retried for 24 hours.
  A notice can arrive twice, or after a newer one, so remember the event `id` and trust the `status`
  inside. `POST /api/v1/merchant/test-webhook` sends a signed `webhook.test` right away and
  returns what your server answered. `GET /api/v1/merchant` shows how many notices are waiting and
  the last error.
- **More addresses**: `POST /api/v1/webhooks` with `{ "url", "name", "events" }` adds one, up to five in all. Each has its
  own secret and hears only the `events` you list, such as `payment.paid` or a whole group, `access.*`. The main
  address always hears everything. Add `"notify": ["whk_..."]` to a payment and, besides the main one, only those hear about it: one address
  per branch or per app. `POST /api/v1/webhooks/{id}/test` tries one, `DELETE` removes it.
- **Before you run out**: `limit.near` arrives once a day when the key has made 80% of the payments it can make that day.
  `limit.customers` arrives at most once a day when a new customer was turned away because the free ones are full.
- **Events feed**: `GET /api/v1/events?after=evt_...` lists the same events in order.
- **Telegram**: `POST /api/v1/telegram` returns `url`, a link that works once within ten minutes.
  Opened in Telegram, it adds this key's payment alerts to that chat. It gives no control over the
  key. The chat can remove them in the bot's settings.<!--telegram--> See the [Telegram guide](../TELEGRAM.md).<!--/telegram--> `telegram_unavailable` means no bot is running.
- **MCP**: `POST /mcp` speaks the Model Context Protocol (Streamable HTTP) with the same key. Listing the tools needs no key. A field that
  a tool does not have is refused, and the answer lists the ones it has. It is in
  the [official registry](https://registry.modelcontextprotocol.io/v0/servers?search=com.critorino) and [on Glama](https://glama.ai/mcp/connectors/com.critorino/payments), where you can read each tool.
  Tools: `create_payment`, `get_payment`, `list_payments`, `cancel_payment`, `list_events`, `check_setup`,
  `simulate_payment`, `create_product`, `list_products`, `sell_product`, `has_paid`, `spend_credits`, `get_report`,
  `get_services`, `find_coins`, `quote_purchase`, `create_purchase`, `get_purchase`, `quote_swap`,
  `create_swap`, `get_swap`, `get_account`, `get_license`, `buy_license`, `list_payouts`, `link_telegram`.

**When an agent needs its owner to pay for something**, it creates a payment to the other party's address with
`"askOwner": "Hosting for March, due on Friday"`. The owner hears at once, in Telegram or by webhook
(`payment.requested`), with the reason and the link, and pays from their own wallet. The agent never holds a key,
and learns that it was paid like any other payment.

## Your look, your records, your address

- **Your brand on the checkout**: `PATCH /api/v1/merchant` with `{ "brand": { "name", "color", "logo" } }`. `color` is written
  like `#7a3cff` and `logo` is a PNG, JPEG or WebP picture as a data URL, at most 30 KB. It shows on payments this key creates and on no other link,
  with a small line that says who handles the payment. `"brand": null` removes it. Imitating another business gets it switched off.
- **A month as a spreadsheet**: `GET /api/v1/payments.csv?month=2027-01`. Past 2,000 payments, the `Critorino-Next` header has the
  `cursor` of the next part.
- **A report in your own money**, with a [license](#limits-and-licenses): set `"reportCurrency": "COP"` with `PATCH /api/v1/merchant`, and each payment's
  value is written down within minutes of its arrival. `GET /api/v1/report?month=2027-01` adds it up by coin and by day. What arrived before you
  chose a currency has no value. Free to try with a test key.
- **Your own web address**, with a license: `POST /api/v1/domain` with `{ "domain": "pay.yourshop.com" }` answers with the DNS
  record to add. Once `POST /api/v1/domain/check` finds it, new links open there. Links already sent keep opening for
  30 days after a license ends.

## Payouts on a later day

Pay a team, freelancers or suppliers on a date, with nobody at the computer. **You sign each payment beforehand, and we
only send it.** USDC has this built in (EIP-3009): a signature says who gets how much, and from what moment on. The token
refuses it earlier, a second time, for another amount or for anyone else. So we never hold a key of yours, and the most our service
could do wrong is not send it.

- **Where:** USDC on Base, Arbitrum and Polygon. We pay the network fee. It comes with a [license](#limits-and-licenses), up to 500
  payments a month.
- **Limits:** up to 100 people in each payout, at least 1 USDC for each, and up to a year ahead. `until` is between 1 and 31 days after `at`.
- **Without code:** the Critorino console signs a list of people for one day or for the next months, under Payouts.
- **Everybody or nobody:** if the address holds too little on the day, nobody is paid. You hear about it
  (`payout.needs_funds`, also two days ahead), and it is tried again every ten minutes until `until`.

```js
const domain = { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC_ON_BASE };
const types = { TransferWithAuthorization: [
  { name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" },
  { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" } ] };
const nonce = hexlify(randomBytes(32));
const signature = await wallet.signTypedData(domain, types, { from, to, value: 1200500000n, validAfter, validBefore, nonce });
```

```http
POST /api/v1/payouts
Idempotency-Key: team-2027-01
{
  "name": "Team, January", "network": "BASE", "from": "0xYourAddress",
  "at": "2027-01-31T14:00:00Z", "until": "2027-02-07T14:00:00Z",
  "payments": [ { "to": "0x...", "amount": "1200.50", "name": "Ana", "nonce": "0x...", "signature": "0x..." } ]
}
```

`at` and `until` are the moments you signed, `validAfter` and `validBefore`. Each signature is checked when it arrives, so a mistake shows
at once and not on the day. `GET /api/v1/payouts/{id}` has each person's `status` and `txHash`. `DELETE` erases what you signed, until it is on its way.
The names and amounts are stored encrypted, and a signature is erased as soon as it has been used. The source code has a complete
example, `examples/scheduled-payout.ts`. With a test key, `POST /api/v1/payouts/{id}/simulate` plays the day.

- **Events:** `payout.paid`; `payout.needs_funds`; `payout.partly_paid` when USDC refused somebody, such as an address it has blocked;
  `payout.missed` when the time ran out.
- **Pay from an ordinary address**, not a smart account: those check signatures in their own way.

## Errors

Every error is `{ "error": { "code", "message", "hint", "docsUrl" } }`. `hint` says what to do next, and `docsUrl`
opens the matching row here. After a 5xx, a timeout or a lost connection, send the same request again with the same
`Idempotency-Key`: if the first one did finish, you get its answer instead of a second payment. `Retry-After`
says how many seconds to wait.

| Code | Status | What to do |
|---|---|---|
| `missing_key` | 401 | Send `Authorization: Bearer crt_...` |
| `invalid_key` | 401 | Check for a missing character, or get a new key |
| `invalid_request` | 400 | The message names the field and what it accepts. With a practice key, a field that does not exist is refused too, with the name you probably meant; a live key ignores it |
| `invalid_json` | 400 | Send a JSON object with `Content-Type: application/json` |
| `body_too_large` | 413 | Keep the request under 48 KB |
| `idempotency_key_required` | 400 | Add an `Idempotency-Key`, such as your order number: 1 to 128 characters, without accents or emoji |
| `idempotency_mismatch` | 409 | That `Idempotency-Key` was used for something else. Use a new one |
| `request_in_progress` | 409 | The same request is still being worked on. Send it again in a few seconds |
| `duplicate_reference` | 409 | You already have a payment with this `reference`. Read it, or use another |
| `address_busy` | 409 | The address has an open payment. Use another, or wait until it closes |
| `no_address` | 409 | Send `accept[].address`, upload addresses or connect a watch key |
| `not_open` | 409 | Money has arrived or the payment is finished, so it cannot be cancelled |
| `not_found` | 404 | Check the id. Test and live keys see different payments |
| `pool_full` | 409 | 5,000 unused addresses are stored for that network. Upload more once some are used |
| `no_webhook` | 409 | Set `webhookUrl` first |
| `webhook_exists` | 409 | That address already gets this key's notices |
| `webhook_limit` | 409 | Five addresses is the most. Delete one first |
| `test_key_required` | 400 | Only payments made with a test key can be simulated |
| `no_product` | 404 | Check the product's id |
| `not_for_sale` | 410 | The product was taken off sale |
| `too_many_products` | 409 | A key holds 200 products. Archive the ones you no longer sell |
| `already_paid` | 409 | That customer already has it. Open it with their pass |
| `one_at_a_time` | 503 | Every address is waiting for somebody. Try again in a few minutes |
| `finish_first` | 429 | The same visitor has three unpaid sales open with this seller |
| `sale_unavailable` | 503 | The seller's setup does not allow the sale. Their `GET /api/v1/check` says why |
| `not_taking_customers` | 503 | Shown to buyers when the seller needs a license for more customers |
| `invalid_pass` | 401 | Send the pass exactly as it was given |
| `access_revoked` | 403 | The seller closed it |
| `no_credits` | 409 | The product is not a pack of credits. Read `paid` instead |
| `not_enough_credits` | 402 | Offer more: `buy` again with the same pass |
| `license_required` | 403 | See `GET /api/v1/license` |
| `payouts_unavailable` | 503 | Payouts for later are not running now. Pay from the console |
| `too_many_payouts` | 429 | A license covers 500 payments for later each month |
| `domain_unavailable` | 503 | This service does not offer own web addresses |
| `domain_taken` | 409 | Another key uses that address |
| `lookup_failed` | 503 | The DNS record could not be read. Try again in a minute |
| `shop_halted` | 403 | Support switched off the look and the product pages of this shop. Open a ticket |
| `no_brand` | 404 | The link carries no brand. The checkout keeps its usual look |
| `key_exists` | 409 | That watch key is already connected |
| `key_in_use` | 409 | Wait until its open payments finish, then remove it |
| `live_only` | 400 | Purchases and swaps move real money. Use a live key |
| `live_key_required` | 400 | Licenses apply to live keys |
| `price_unavailable` | 503 | None of the coins has a price. Try again in a minute, add USDC or USDT, or ask for the amount in the coin itself |
| `chain_unavailable` | 503 | A network did not answer. Try again in a few seconds |
| `card_amount` | 400 | The amount is outside the card limits. Send `skipUnavailable: true` to keep selling in crypto |
| `card_unavailable` | 503 | The same, or send it again without `card` |
| `exchange_refused` | 400 | The message says why: often the amount or the address |
| `exchange_unavailable` | 503 | Hide purchases and swaps until `GET /api/v1/services` says they are back |
| `license_unavailable` | 503 | Licenses are not on sale. The free limits apply |
| `license_busy` | 503 | Nothing was charged. Try again in a few minutes |
| `telegram_unavailable` | 503 | Use a webhook or the events feed |
| `daily_limit` | 429 | Wait until 00:00 UTC. Ask at [support](/support) if you sell more than this |
| `too_many_open` | 429 | Cancel payments nobody will pay. Ask at [support](/support) if you need more |
| `too_many_unpaid` | 429 | 100 swaps and purchases in a day that nobody paid. Start one only when the customer is ready to pay |
| `rate_limited` | 429 | Wait a minute. Use webhooks or the events feed instead of polling |
| `invalid_challenge` | 400 | Ask for a new challenge |
| `challenge_expired` | 400 | Ask for a new challenge and solve it within ten minutes |
| `challenge_used` | 409 | Each challenge gives one key. Ask for another |
| `work_insufficient` | 400 | The nonce does not reach the difficulty. Keep searching |
| `support_busy` | 429 | Too many tickets this hour. Try again later |
| `ticket_not_found` | 404 | Check the ticket's id and token |
| `thread_full` | 409 | Open a new ticket with the same reference |
| `unknown_tool` | 404 | Call `tools/list` for the MCP tools |
| `no_route` | 404 | Check the path |
| `method_not_allowed` | 405 | Check the method |
| `busy` | 503 | Too many requests at once. Send it again in a few seconds |
| `moving` | 503 | The service is changing servers. Send it again after the seconds in `Retry-After` |
| `internal` | 500 | Something failed on our side. Send it again |

## Support

Anyone, an agent included, can open a support ticket without a key. Get a challenge from
`GET /api/v1/support/challenge` (lighter than the key challenge), solve it the same way, then:

```
POST /api/v1/support/tickets
{ "topic": "card", "reference": "CRT-7Q2M-K9PX", "message": "Paid by card, checkout still waiting.", "challenge": "...", "nonce": "..." }
```

`topic` is `payment`, `card`, `conversion`, `buy`, `api` or `other`; the first four need a
`reference` (the order reference, the card payment or conversion ID, or the transaction hash).
`email` is optional. The answer carries `id` and `token`, shown once: read the thread with
`GET /api/v1/support/tickets/{id}`, reply with `POST .../messages` and close it with
`POST .../close`, each with `Authorization: Bearer {token}`. People use the same thing at
`/support`. Tickets are deleted 90 days after the last message. Codes: `support_busy` (too many
tickets in the last hour; nothing was saved), `ticket_not_found`, `thread_full`.

## Limits and licenses

Everything you need to take payments and sell is free. A license adds work the service keeps doing for you.

| | Free | With a license |
|---|---|---|
| Crypto payments, cards, products, notices, brand, spreadsheet | Yes | Yes |
| Customers with a subscription or credits at the same time | 10 | All of them |
| Monthly report in your own money | No | Yes |
<!--domains-->| Your own web address for the checkout | No | Yes |
<!--/domains--><!--payouts-->| Payouts signed now and sent on their day | No | Yes |
<!--/payouts-->| Finished payments and their events kept | 30 days | 365 days |

These limits protect the service and are the same for every key: 200 new payments a day, 100 open at once, 100 swaps and purchases a day
that nobody has paid, and 120 requests a minute that change something (600 that read). Without a key, each connection can start 30 sales a minute. `GET /api/v1/merchant` returns the current numbers. If your shop sells more,
ask at [support](/support).

You pay once for a number of months, every length includes the same, and nothing renews. `GET /api/v1/license` (MCP
`get_license`) needs no key and returns the price of each length, $12, $29, $49 or $89 today for 1, 3, 6 or 12 months; `sale` is
`null` while licenses are not on sale. With a
key it also returns `active`, `until`, how many `customers` you serve, and your recent orders. Card
payments, purchases and swaps [cost the same](#what-critorino-charges) with or without one.

Past 10 customers without a license, those you have keep working and can renew. New ones are refused: your key gets
`license_required`, and a buyer reads only that you are not taking new customers. Test keys have no such limit.

To buy one with a live key:

```
POST /api/v1/license
Idempotency-Key: license-2027-01
{ "months": 3 }
```

`months` is one of the lengths in `sale.terms`. The answer carries `amountUsd` and `payment`, a payment
to Critorino, the same object `POST /api/v1/payments` returns: send a person to its `checkoutUrl`. It
stays open for an hour, and a new order closes an unpaid one. About a minute after the payment arrives
the license starts, or is extended from its current end if it is still active. An agent cannot pay it
for you: `buy_license` over MCP returns the same link for a person to open.

Your webhook and events feed report `license.started`, `license.ending` 14 days before the end, and
`license.ended`. After the end, older payments and the report are kept for 30 more days, until
`historyKeptUntil`, so there is time to renew or copy them.

A finished payment (paid, overpaid, underpaid, expired, late or cancelled) and its events are
deleted once the keep period has passed since watching it stopped. Copy what you need from the
webhook, the events feed or the spreadsheet into your own records. Open payments are never deleted.
