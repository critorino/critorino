<p align="center">
<img src="./assets/brand/banner.svg" alt="Critorino" width="880" />
</p>

<p align="center">
  <b>Get paid in crypto, straight to your own wallet.</b><br />
  No account, no KYC for sellers, no one holding the money.
</p>

<p align="center">
  <a href="#start">Start</a> &middot;
  <a href="./docs/RELEASES.md">Downloads</a> &middot;
  <a href="./docs/api/LINKS.md">Payment links</a> &middot;
  <a href="./docs/DEPLOYMENT.md">Deploy</a> &middot;
  <a href="./docs/SECURITY.md">Security</a> &middot;
  <a href="./AGENTS.md">For AI assistants</a>
</p>

---

A payment request in Critorino is a link. It carries the order, the customer opens it, picks a coin and pays
your address directly. Their browser confirms the payment from the blockchain.

```
https://critorino.com/pay#to=base:0xYourAddress&amount=25.00&name=Your%20Shop
```

You can write that link by hand, in any programming language, or with the form at `/request`. This repository
adds everything around it, to run yourself:

| | What it does |
| --- | --- |
| **Console** | Watches your wallets from public keys, makes payment links, tracks each one, sends and collects funds |
| **Checkout** | The page your customer pays on, with a QR code, browser wallets and receipts. English and Spanish |
| **Request page** | A public form that turns an address and an amount into a link, a QR code or a PDF |
| **Buy and swap** | Buy crypto with a card, or change one coin for another, to your own address. |
| **Android app** | The console on a phone, with signing in Rust. Tells you when a payment arrives |
| **Server** | One small Rust program. No database, no accounts, no keys |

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

The console watches a few more, such as ETH on Base or USDT on Polygon, so money sent by mistake is found.
Customers who hold another coin can still pay: it is converted on the way and you receive USDT.

## Start

**Without installing tools.** Download the program for Windows or Linux from the
[releases](./docs/RELEASES.md). It is one file: an app with its own window on Windows, and the console in your browser on Linux.

**Only the page your customers see, on your own address.** [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YOUR-USERNAME/critorino)\
Free, with no server. Then point your console at it ([how](./docs/LINK-ADDRESS.md)).

**From the code.** You need [Node 24](https://nodejs.org) and [Rust](https://rustup.rs).

```bash
git clone https://github.com/YOUR-USERNAME/critorino.git
cd critorino
npm ci
npm run build:web
npm start
```

Open <http://localhost:3001> and create a wallet, or watch one you already have. Write the recovery phrase on
paper: it is the only way to move your money, and nobody can recover it for you.

Try it on test networks first. A test link cannot be paid on the real checkout, or the reverse.

```bash
CRITORINO_CHAIN_ENV=testnet npm start
```

## How it works

```
   your recovery phrase                      your customer
   (on paper, typed only to send)                  │ opens the link
            │                                      ▼
            ▼                               ┌─────────────┐
   ┌─────────────────┐    a payment link    │  Checkout   │
   │     Console     │─────────────────────▶│ (browser)   │
   │ signs in the tab│                      └──────┬──────┘
   └────────┬────────┘                             │ pays your address
            │ watches public addresses             ▼
            └───────────────────────▶      the blockchain
```

- **The server holds no keys.** Whoever breaks into it learns which addresses you use, which is already public.
- **Signing happens on your device.** The phrase is typed when you send, used in that tab and never saved.
- **The order stays out of server logs.** It sits after the `#` in the link, which browsers never send.

## Fees

Crypto payments are free. Card payments, card purchases and swaps go through Critorino's own services, which
hold the provider accounts those need and charge a fee, there to read before anyone pays. They are on by default and
can be switched off or replaced. [What each one costs, and why](./docs/OPEN-SOURCE.md#fees).

## Documentation

| To... | Read |
| --- | --- |
| Add payments to a site or store | [Integrations](./docs/api/INTEGRATIONS.md), [payment link format](./docs/api/LINKS.md) |
| Put it on a server, Cloudflare or any static host | [Deployment](./docs/DEPLOYMENT.md), [where links open](./docs/LINK-ADDRESS.md) |
| Give every order its own address from your store | [Store integration](./docs/INTEGRATION.md) |
| Put the console inside your own admin panel | [Admin panel](./docs/ADMIN-PANEL.md) |
| Change the name, the look or the coins | [Making it yours](./docs/FORKING.md) |
| Use the hosted API, with webhooks and MCP | [Hosted API](./docs/api/HOSTED.md) (in development) |
| Sell subscriptions, credits or part of a page | [Examples](./examples), [hosted API](./docs/api/HOSTED.md#sell-products-subscriptions-and-credits) |
| Understand how it is built | [Architecture](./docs/ARCHITECTURE.md) |
| Let an AI assistant work on it, or use it | [AGENTS.md](./AGENTS.md), [guide for agents](./docs/api/AGENTS.md) |

## Security

Read the [security model](./docs/SECURITY.md) before using real money. You are the only one who can move your
funds, which also means nobody can undo a mistake. Start small, and never type a phrase that has been in a
screenshot, a chat or a file. To report a vulnerability, open a private security advisory on this repository.

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md). MIT licensed. The Critorino name and logo are not part of the licence: a version of
your own needs [its own](./docs/FORKING.md#your-name-and-look).
