# Architecture

Critorino has one idea: the order travels in the link, and the money goes straight to the seller's address. So
there is no order database, no account and no server that a payment depends on.

## Parts

| Part | Runs | Knows |
|---|---|---|
| Checkout (`/pay`) | In the customer's browser | One order: what its link says |
| Request page (`/request`) | In the seller's browser | The addresses typed into it |
| Console (`/`) | In the owner's browser, on their computer, server or phone | Public keys and requests, encrypted |
| Server | A small server, or Cloudflare Pages | Settings, prices and short links. No keys |
| Card, purchase and swap services | On Critorino's servers | What one card payment, purchase or swap needs |
| Hosted API (optional) | On Critorino's servers | The addresses and payments an app sends it |

The first four are in this repository. A payment in crypto uses none of the others.

## A payment

1. The seller makes a link. The order goes after the `#`, which browsers never send to a server.
2. The customer's page reads it, checks every field again, and shows the coins its addresses allow.
3. The page fixes an amount from a public price feed, rounding up, and shows the address and a QR code.
4. It reads the address on public blockchain endpoints. The first reading is the starting balance, so money that
   was already there never counts.
5. When enough arrives, it shows the payment as received. The console applies the same rule on its own.

## Choices that shape the code

- **The link is validated twice**, when it is made and when it is opened, because anyone can edit a link. A link
  that would show less than the whole order is refused.
- **Two servers, one contract.** The Rust server and the Cloudflare Functions answer the same requests and must
  pass the same tests, so either can be used without changing the pages.
- **Pages work without a server.** On a static host they use the settings built into them and full links.
- **Only public keys are stored.** The console encrypts them with a passphrase or a key held by the browser. A
  recovery phrase is typed to send, and forgotten after, unless the person saves a spending key on their own device.
- **Everything is a dry run first.** Moving funds shows what would happen, and sending needs a second step.
- **Unknown is a value.** A balance that could not be read is unknown, never zero, in the code and on screen.
- **Few dependencies.** Pages use the browser's own encryption and small signing libraries. The Android app needs
  no Gradle and its Rust core brings no wallet framework.
- **Cards, purchases and swaps are separate services**, because they need provider accounts. The pages ask whether
  each one is available before offering it, and crypto payments never depend on them.

## Where to read more

[Payment links](./core/payment-links.md), [receipts and language](./core/receipts-and-language.md),
[keys and signing](./chains/keys-and-signing.md), [console](./web/console.md), [checkout](./web/checkout.md),
[request page](./web/request.md), [languages](./web/languages.md), [Android app](./android/README.md),
[security](./SECURITY.md).
