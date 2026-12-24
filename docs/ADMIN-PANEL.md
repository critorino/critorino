# Put Critorino inside your own admin panel

How to make the console part of a store or app you already run: behind your login, under your address,
with your own orders, key changes and refunds. [Connect your store](./INTEGRATION.md) covers orders and
payment links; this page covers the admin side.

## Who does what

| Your store | Critorino |
|---|---|
| Login, sessions, who is an admin | Nothing: it has no users |
| Orders, customers, emails, what "paid" means for you | The checkout page and the balances |
| Which public keys are in use, and when they changed | Deriving addresses from the keys it is given |
| Recording refunds: owed, sent, transaction | Sending the money, from your browser, after you type the recovery phrase |

Your store never needs a private key or a recovery phrase, and must refuse to save one.

## 1. Serve the console behind your login

Run the server on a private port, under a path of your site, with a shared secret:

```bash
PORT=3001 CRITORINO_BASE_PATH=/admin/payments CRITORINO_CONSOLE_SECRET=<24+ random characters> ./critorino-server
```

With the secret set, the server answers anyone who lacks it as a checkout only. Someone who reaches the
port directly gets the payment pages and never your balances.

Then forward `/admin/payments` through your app. [`examples/admin-proxy.ts`](../examples/admin-proxy.ts)
is a complete, tested version for any framework with standard `Request` and `Response`:

```ts
import { serveCritorino } from "./admin-proxy.ts";

const handler = (request: Request) => serveCritorino(request, {
  mount: "/admin/payments",
  critorino: "http://127.0.0.1:3001",
  secret: process.env.CRITORINO_CONSOLE_SECRET!,
  isAdmin: async (request) => hasAdminSession(request),   // your own check
  loginUrl: "/admin/login",
});
```

Rules it follows, which you should keep if you write your own:

- **Customers have no login.** `/pay`, its scripts and `GET /api/orders/<ref>` are public. Everything else
  is private, including anything added later.
- **Only an admin may create short links.** `POST /api/orders` replaces a link by its order number, so a
  public one would let a stranger point your order at their own wallet.
- **Never pass on the visitor's headers.** The secret is added after the login check, and a copy sent by a
  browser is dropped.
- Keep your admin cookie `HttpOnly`, `Secure` and `SameSite=Strict`, so other sites cannot act as you.

### Sessions

The console is a page that keeps working after it loads, so signing out elsewhere does not blank it.
Solve it on your server in two parts: one idle clock for every admin page, wound only by real activity
and not by automatic refreshes, and a small script in the console page that asks
"am I still signed in?" and goes to the login page when the answer is no. Let the admin choose how
long a session lasts.

## 2. Change which addresses are watched

Addresses come from extended **public** keys, so changing keys changes every new address. Keep a table of
versions and never edit or delete a row:

```sql
CREATE TABLE key_versions (
  id           TEXT PRIMARY KEY,
  evm_xpub     TEXT, tron_xpub TEXT, btc_xpub TEXT,
  chain_env    TEXT NOT NULL,             -- mainnet or testnet
  is_active    INTEGER NOT NULL DEFAULT 0,
  label        TEXT,
  created_at   TEXT NOT NULL,
  retired_at   TEXT
);
CREATE UNIQUE INDEX one_active_key ON key_versions (is_active) WHERE is_active = 1;
```

The admin page needs two actions:

- **Add a version and make it active.** Refuse anything that looks like a private key or a phrase, and
  never repeat the rejected value in the error. Retire the old version in the same transaction.
- **Go back to an earlier version**, for when the wrong key was pasted.

After a change:

1. Derive address 0 in your store and compare it with the console's Treasury view. A valid-looking key
   from the wrong level gives addresses nobody can spend from. Take no orders until they match.
2. In the console, open **Keys and backup**, choose **Watch a different wallet** and paste the same public
   keys. Your payment requests stay.
3. Keep watching the retired version. Customers with an old link still pay the old addresses.

Every order records the key version and the address number it used, and the database refuses to give
one number to two orders: `UNIQUE (key_version_id, derivation_index)`.

## 3. Track payments

Your store decides when an order is paid, from the blockchain. Show the customer and the admin which of
these is true, because each needs a different answer:

| Situation | Meaning | What to say |
|---|---|---|
| Never started | No address was ever shown | Place the order again |
| Awaiting | The window is open and nothing arrived | Time left to pay |
| Confirming | Money is on the chain, not final yet | Do not pay again |
| Paid | Enough arrived and is confirmed | Done |
| Expired | The window closed and nothing arrived | Place the order again |

Write every change to an events table: the order, old and new status, amount, who did it (system, admin or
customer) and when. That table answers every later dispute.

The hosted API (`docs/api/HOSTED.md`) can do the watching for you and call your webhook instead.

## 4. Refunds

A refund is a payment you send, so there are two separate facts, recorded in two steps:

1. **Owed.** The admin records the amount, the reason, and the address the customer confirmed. With no
   address, it stays owed and cannot be marked as sent. Ask for an address: the one the payment came from
   may belong to an exchange.
2. **Sent.** The admin sends it from the console, then records the transaction hash. Without a hash the
   store refuses to say "refunded".

One "mark as refunded" button lets a status claim money moved when nothing did. Cancelling a refund needs
a written reason. Show the total still owed on the dashboard.

## 5. Cards, purchases and swaps

These work from an embedded console with nothing to configure, and pay out to the address you give. They use
[Critorino's services](./OPEN-SOURCE.md#why-three-features-use-our-services).

## Before you go live

- Sign out and open the console's path: you should land on your login page.
- Open the server's port directly without the secret: `/` must answer 404.
- Pay a small test order, mark it refunded with a real transaction, and check the events.
- Change keys on testnet, and confirm that an old link still shows the old address.
