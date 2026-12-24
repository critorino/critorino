# Run Critorino yourself

The same software behind this site, free and open source under the MIT licence. Run it on your own
server, a free static host or your laptop, and keep every key on your own device.

## What you get

| Feature | What it does |
|---|---|
| Watch your wallets | Reads every address of your wallets from public keys only, across Bitcoin, Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain, TRON and Solana. Monero payments to your links are read with a view key, which cannot spend |
| Request payments | Payment links, QR codes, PDF invoices and email snippets, with items, images, notes and deadlines |
| Track every request | Which requests are open, paid, short, over or late, matched to your addresses automatically |
| Send and sweep | Move funds or collect many addresses into one. Your recovery phrase is typed only when you send and is used in your browser, never stored. If you prefer, save a key on your own device and approve with a password or fingerprint, up to a daily limit |
| Pay several people | Paste a list from a spreadsheet, check every line and approve it once. Keep it and be told when it is due each week or month. Nobody is paid twice when a page closes halfway |
| Swap | Swap between thousands of coins at `/swap`, or other coins into USDT from the console, always to your own address |
| Buy crypto by card | Buy BTC, ETH, SOL, USDT and other coins on your networks with a debit or credit card, delivered to your own address |
| Take card payments | Let customers pay your links by card; you receive USDC |
| Your checkout, your domain | The customer-facing checkout and request page on your own site, or embedded in your pages |
| Agent-ready | `AGENTS.md` and `CLAUDE.md` in the repository tell coding assistants how the code is built and what must never change, so you can ask one to adapt it |

The Android app does the same, except hosting a checkout, and signs on the phone. Download it from this site; a copy on F-Droid comes later.

## What it never does

- It never holds your recovery phrase or private keys. The server has no key material at all; the
  console stores only keys that watch, encrypted with your password on your device.
- It never sits between your customer and your wallet. Payments go straight to your addresses.
- It never tells us about you or your wallets. The only outside calls are the public blockchain endpoints, a price feed,
  and Critorino's card and conversion services when you use those features. The apps downloaded from this
  site also ask it once a day which version is the newest, and you can turn that off.

## Fees

Crypto payments are free: no Critorino fee, ever. Card payments to a merchant carry one service fee,
6% today and always between 5% and 10%, plus the card provider's own 2-5%. Buying crypto with a card
carries 4% and swapping 1%, already taken out of the amount you see, like the card provider's, the
exchange's and the network's fees. When a customer pays with another coin it costs you nothing:
their price includes the exchange's cost, and 0.5% to 1% of the payment for Critorino. Fees are there
to read before anyone pays.

### Why three features use our services

Crypto payments never touch us: your server or your browser reads the blockchain directly. Cards,
card purchases and swaps are different. They need provider accounts, and we already hold those, so
your copy calls `card.critorino.com`, `ramp.critorino.com` and `swap.critorino.com` and works from
the first minute with nothing to sign up for. That is also how the project earns. The services never
receive your keys or your recovery phrase, and they pay out only to the address you give.

Turn them off with `CRITORINO_CARD_API=off`, `CRITORINO_RAMP_API=off` and
`CRITORINO_SWAP_API=off`, or point them at services of your own; a fork that replaces them needs its
own provider accounts and keys.

## Where it runs

| Place | Cost | Notes |
|---|---|---|
| A small VPS | From a few dollars a month | Console, checkout and request page; one Rust binary behind any HTTPS proxy |
| Cloudflare Pages | Free plan | Checkout and request page, plus short links |
| Any static host | Free on most | Checkout and request page with full links |
| Your own computer | Free | The console runs locally; your links open at critorino.com, or through a temporary tunnel (`docs/LINK-ADDRESS.md`) |

The deployment guide in the repository (`docs/DEPLOYMENT.md`) walks through each, with copy-paste
settings.

## On your own computer

There is a ready program for Windows and Linux: one file with everything inside. On Windows it is an app with its
own window; on Linux it opens the console in your browser. Nothing else on your network can reach it.
Get it from the repository's releases, or build it with `npm run release` (`docs/RELEASES.md`).

## On a server

- **What it needs.** The program uses about 10 MB of memory and no database, so the smallest VPS is enough. You add a
  domain and an HTTPS proxy such as Caddy or nginx.
- **Installing it.** Take the Linux file from the releases and start it with `--no-browser`. There is nothing to build.
- **Updating it.** Replace the file and restart it. Links you already sent keep working, because the order is inside them.
- **What to back up.** Your keys and requests are in your browser, not on the server: export a backup in the console's
  settings. If you use short links, set `CRITORINO_DATA` and copy that folder too.
- **What to keep private.** The console has no login. Publish only the checkout, and reach the console through SSH, a VPN
  or an access gate.

## Start in five minutes

To run it from the code:

```bash
git clone <repository> critorino && cd critorino
npm ci && npm run build:web
cargo build --release -p critorino-server
./target/release/critorino-server
```

Open `http://localhost:3001`, connect your wallet's public keys (or paste a phrase to derive them;
it is wiped right after), and make your first payment link.
