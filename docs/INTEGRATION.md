# Connect your store

For a store or app that keeps its own orders and gives each one its own address. If you only need to take a
payment, a link is enough: see [Integrations](./api/INTEGRATIONS.md).

Critorino keeps no orders on purpose. Your store knows who bought what; Critorino shows the checkout and lets
you move the money.

| Your store | Critorino |
|---|---|
| Gives each order an address number | Shows the balance and history of every address |
| Builds the payment link | Shows the checkout and checks the link |
| Decides when an order is paid | Sends and collects the funds |

You need up to three public keys, once. The console shows them under **Keys and backup**. They can watch, never
spend, but they reveal every address of the wallet, so keep them on your server.

| Key | Covers |
|---|---|
| `xpub` for EVM | Ethereum, Base, Arbitrum, Polygon and BNB Smart Chain: the same address on all |
| `xpub` for TRON | TRON |
| `zpub` for Bitcoin (`vpub` on testnet) | Bitcoin |

Solana has no such key. Paste a list of addresses from the console, or use one address: each link carries its own
reference.

## 1. Derive addresses on your server

It is a calculation from the key and a number. It needs no network, so taking orders never depends on Critorino.

```js
import { HDNodeWallet } from "ethers";

export const evmAddress = (xpub, index) => HDNodeWallet.fromExtendedKey(xpub).deriveChild(index).address;
```

`deriveAddresses` in [`packages/chains/src/keys.ts`](../packages/chains/src/keys.ts) does the same for every
network, Bitcoin and TRON included.

> [!IMPORTANT]
> **Compare address 0 with the console before the first order.** A key exported from the wrong level gives
> addresses that look right and that nobody can spend from. Stop your server from starting if they differ.

## 2. Give each order its own number

Two orders on one address cannot be told apart once paid: not by amount, time or sender. Let the database refuse
it.

```sql
CREATE TABLE key_versions (
  id          SERIAL PRIMARY KEY,
  evm_xpub    TEXT NOT NULL,
  tron_xpub   TEXT,
  btc_xpub    TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE payment_addresses (
  key_version_id    INT  NOT NULL REFERENCES key_versions(id),
  derivation_index  INT  NOT NULL,
  order_id          TEXT NOT NULL,
  amount_usd        NUMERIC(18,2) NOT NULL,
  expires_at        TIMESTAMPTZ,
  UNIQUE (key_version_id, derivation_index)
);
```

Take a number in one statement, and retry if it hits the constraint. Reading the highest number first and
inserting afterwards lets two customers get the same one.

```sql
INSERT INTO payment_addresses (key_version_id, derivation_index, order_id, amount_usd, expires_at)
SELECT $1, COALESCE(MAX(derivation_index) + 1, 0), $2, $3, now() + interval '30 minutes'
  FROM payment_addresses WHERE key_version_id = $1
RETURNING derivation_index;
```

A number can be used again only when its order is closed and its address is empty. When you change keys, keep the
old row: customers with an old link still pay the old addresses.

## 3. Build the link

The readable form is enough for most stores. Every field is in the [link reference](./api/LINKS.md).

```js
const link = `https://pay.your-store.com/pay#${new URLSearchParams([
  ["to", `base:${evmAddress(xpub, index)}`],
  ["to", `ethereum:${evmAddress(xpub, index)}`],
  ["amount", order.total.toFixed(2)],
  ["name", "Your Store"],
  ["ref", order.id],
  ["expires", String(Date.now() + 30 * 60 * 1000)],
  ["return", `https://your-store.com/orders/${order.id}`],
])}`;
```

Only the networks you list are offered. A link cannot be withdrawn, only expire, so give it a deadline. To fix the
coin and network, for instance on a printed invoice, add `coin` and `network`: the QR code then opens the
customer's wallet directly.

## 4. Notice the payment

Watch the address from your own server. The console shows payments only while it is open.
[Knowing that you were paid](./api/LINKS.md#knowing-that-you-were-paid) lists what to read on each network. The
[hosted API](./api/HOSTED.md) can watch for you instead, once it is available.

| What you see | Meaning | Deliver? |
|---|---|---|
| Unconfirmed | It is on its way. Tell the customer | No. A Bitcoin payment can still be replaced |
| Confirmed once | Settled for small amounts | Digital goods, low value |
| Confirmed enough for you | Settled | Yes |

- **Count only what arrived after the order was made.** An address used before may still hold older money.
- **Allow a small difference.** The checkout asks for a rounded-up amount, but exchanges may take their fee from what
  they send. Critorino accepts 99.9%. Below that, ask a person instead of cancelling.
- **Expect late payments.** Money can arrive after the deadline, at a price that has moved.

## 5. Collect the money

Funds stay on each order's address until you move them. In the console, **Move funds** checks the transfer first,
then asks for your recovery phrase and signs in your browser.

- **Tokens need network coins.** An address with USDC and no ETH cannot pay for its own transfer. Address 0 is the
  fee wallet: keep a little of each network's coin on it.
- **Payments on the wrong network** are usually yours anyway. Every EVM network shares the address, and the console
  looks for tokens you do not sell too.

## Before real money

1. Run everything with `CRITORINO_CHAIN_ENV=testnet`: pay an order, see it arrive, move it out.
2. Create a **new** recovery phrase for the real networks. Test phrases end up in screenshots and chats.
3. Take one small real payment and move it out before you announce anything.
