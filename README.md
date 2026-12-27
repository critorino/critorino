<p align="center">
<a href="https://critorino.com"><img src="./assets/readme/critorino.webp" alt="Critorino. Get paid in crypto with a link. From your customer's wallet straight to yours, with no account and no KYC for sellers." width="880" /></a>
</p>

<p align="center">
<a href="https://critorino.com"><img src="./assets/readme/button-site.png" alt="Open critorino.com" height="44" /></a>&nbsp;
<a href="https://critorino.com/download"><img src="./assets/readme/button-download.png" alt="Download the app" height="44" /></a>&nbsp;
<a href="https://t.me/CritorinoBot"><img src="./assets/readme/button-telegram.png" alt="Open the Telegram bot" height="44" /></a>
</p>

<p align="center">
<a href="./docs/api/HOSTED.md">Payments API</a> &nbsp;·&nbsp;
<a href="./docs/api/INTEGRATIONS.md">Stores and websites</a> &nbsp;·&nbsp;
<a href="./docs/api/AGENTS.md">AI assistants</a> &nbsp;·&nbsp;
<a href="./docs/SECURITY.md">Security</a> &nbsp;·&nbsp;
<a href="https://critorino.com/es/">Español</a>
</p>

---

Critorino turns an order into a payment link. Your customer opens it, picks a coin and pays your address. Nobody holds the
money on the way, and crypto payments have no Critorino fee.

This is a complete payment request:

```
https://critorino.com/pay#to=base:0xYourAddress&amount=25.00&name=Your%20Shop
```

Write it by hand, make it in your own code, or fill in [a form](https://critorino.com/request). The customer's browser reads the
blockchain and shows the receipt. The order goes after the `#`, a part of the address that browsers never send, so it
stays out of server logs.

## What is in here

<table>
<tr>
<td width="50%" valign="top">

<picture>
<source media="(prefers-color-scheme: dark)" srcset="./assets/readme/checkout-dark.webp" />
<img src="./assets/readme/checkout-light.webp" alt="The payment page: a choice of coins, a QR code, the exact amount and the order beside it" />
</picture>

**The page your customer pays on**<br />
A QR code, browser wallets and a receipt, in English and Spanish.

</td>
<td width="50%" valign="top">

<picture>
<source media="(prefers-color-scheme: dark)" srcset="./assets/readme/request-dark.webp" />
<img src="./assets/readme/request-light.webp" alt="The request form: a name, an address and an amount, with the finished link and its QR code" />
</picture>

**The form that makes a request**<br />
An address and an amount become a link, a QR code or a PDF.

</td>
</tr>
<tr>
<td width="50%" valign="top">

<picture>
<source media="(prefers-color-scheme: dark)" srcset="./assets/readme/console-dark.webp" />
<img src="./assets/readme/console-light.webp" alt="The console: the total value, the open requests and the coins on each network" />
</picture>

**The console for your wallets**<br />
Balances, every request and what it received. It needs only public keys until you send money.

</td>
<td width="50%" valign="top">

<picture>
<source media="(prefers-color-scheme: dark)" srcset="./assets/readme/buy-dark.webp" />
<img src="./assets/readme/buy-light.webp" alt="The Buy page: 300 dollars, the Bitcoin they buy and where it is sent" />
</picture>

**Buying and swapping crypto**<br />
With a card, or from one coin to another. It arrives at your own address.

</td>
</tr>
</table>

Also here: an Android app that signs in Rust, programs for Windows and Linux, a WooCommerce plugin, and one small Rust
server with no database.

## Find your way

| You want to... | Go to |
| --- | --- |
| Get paid today, without installing anything | [critorino.com/request](https://critorino.com/request) |
| Sell a product, a subscription or credits, without code | [critorino.com/shop](https://critorino.com/shop) |
| Add a button to a website, WooCommerce or Shopify | [Integrations](./docs/api/INTEGRATIONS.md) |
| Start a new store in Next.js | [Starter](./examples/nextjs-store), with order pages and no database |
| Take payments inside an app, with webhooks | [Payments API](./docs/api/HOSTED.md) and its [examples](./examples) |
| Ask an AI assistant to do it | [Guide for agents](./docs/api/AGENTS.md), with an MCP server and a [skill](./skills) |
| Run your own copy | [Keep reading](#run-your-own-copy) |

## Coins and networks

| Network | Customers can pay with |
| --- | --- |
| Bitcoin | BTC |
| Ethereum | ETH, USDC, USDT |
| Base, Arbitrum, Polygon | USDC |
| BNB Smart Chain | BNB, USDC, USDT |
| TRON | USDT |
| Solana | SOL, USDC, USDT |
| Monero | XMR, seen in your console or wallet. The checkout cannot see it |

A customer with another coin can still pay: it is converted on the way and you receive USDT. The console also watches
coins you do not ask for, such as ETH on Base, so money sent by mistake is found.

## Run your own copy

**The app.** Download one file from the [latest release](https://github.com/critorino/critorino/releases/latest). On Windows it opens in its own window, on Linux in your
browser, and on Android it tells you when a payment arrives. [What each file is](./docs/RELEASES.md).

**Only the payment page, on your own address.** Free on Cloudflare, with no server. Then
[point your console at it](./docs/LINK-ADDRESS.md).

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/critorino/critorino)

**From the code.** You need [Node 24](https://nodejs.org) and [Rust](https://rustup.rs).

```bash
git clone https://github.com/critorino/critorino.git
cd critorino
npm ci
npm run build:web
npm start
```

Open <http://localhost:3001> and create a wallet, or watch one you already have. To practise with test coins, start it with
`CRITORINO_CHAIN_ENV=testnet npm start`.

> [!IMPORTANT]
> Write the recovery phrase on paper. It is the only way to move your money, and nobody can recover it for you.

## Who can move your money

Only you.

- **The server has no keys.** It never receives your recovery phrase or a private key, so it cannot send your money.
- **Signing happens on your device.** You type the phrase when you send, and it is not saved. You can also keep a key on the
  device, locked with a password or your fingerprint, up to a daily limit.
- **Nobody can undo a mistake either.** Start with a small amount, and never type a phrase that has been in a chat, a
  screenshot or a file.

The [security model](./docs/SECURITY.md) says what each part protects and what it cannot. To report a vulnerability, open a
[private advisory](https://github.com/critorino/critorino/security/advisories/new).

## Fees

Crypto payments are free. Card payments, buying with a card, and swaps go through Critorino's own services, which charge a fee
that people can read before they pay. They are on by default, and you can switch them off or replace them.
[What each one costs](./docs/OPEN-SOURCE.md#fees).

## Documentation

| To... | Read |
| --- | --- |
| Put it on a server, Cloudflare or any static host | [Deployment](./docs/DEPLOYMENT.md) |
| Write payment links yourself | [Payment link format](./docs/api/LINKS.md) |
| Give every order its own address from your store | [Store integration](./docs/INTEGRATION.md) |
| Put the console inside your own admin panel | [Admin panel](./docs/ADMIN-PANEL.md) |
| Change the name, the look or the coins | [Making it yours](./docs/FORKING.md) |
| Understand how it is built | [Architecture](./docs/ARCHITECTURE.md) |
| Let an AI assistant change the code | [AGENTS.md](./AGENTS.md) |

## Contributing and licence

[CONTRIBUTING.md](./CONTRIBUTING.md) explains how to propose a change. The code is under the [MIT licence](./LICENSE). The Critorino name and logo
are not part of it: a version of your own needs [its own](./docs/FORKING.md#your-name-and-look).
