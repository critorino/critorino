# Working on this code

For AI assistants and people alike. To *use* Critorino in another project, read
[docs/api/AGENTS.md](./docs/api/AGENTS.md) instead.

**Every mistake here is permanent.** There is no rollback, no chargeback and no support desk. A plausible wrong
number is worse than a visible error, and a silent failure is worse than a crash.

## Layout

```
apps/server/         Self-host server in Rust: the built pages, /api/config, /api/prices, /api/health, short links.
apps/web/            Browser pages in TypeScript, built with Vite into apps/web/dist (never edit that folder).
  index.html, src/console/     the console               docs/web/console.md
  pay.html, src/checkout/      the customer's checkout   docs/web/checkout.md
  request.html, src/request/   the public request page   docs/web/request.md
  buy.html, swap.html          card purchases and swaps  docs/api/BUY.md, docs/api/SWAP.md
  site/, src/site/             the public website (npm run build:site)
  site-agents.ts               what search engines and agents read  docs/web/discovery.md
  languages/                   the public pages in Spanish  docs/web/languages.md
  functions/                   the server's HTTP contract on Cloudflare Pages
apps/android/        The app: a small Java shell around the console, keys and signing in Rust.
integrations/        The WooCommerce plugin, in PHP. Its README says how it is translated and packaged.
skills/              A skill that teaches coding assistants to add payments. The site publishes it.
packages/core/       Links, amounts, invoices, receipts, networks, the encrypted vault. No DOM, no network.
packages/chains/     Address derivation, balances, signing and sending on every network.
tests/conformance/   One HTTP suite that both servers must pass.
tests/browser/       Every page in five browser modes, with a make-believe internet. See its README.
docs/ARCHITECTURE.md How the parts fit and why.
```

## Rules

1. **No keys on a server.** No phrase, private key or signing in any server or endpoint. If a task seems to
   need it, stop and say so.
2. **Show only what was read or computed.** No placeholder balances, invented times or fixed status text. What
   could not be read is shown as unknown, never as zero.
3. **Quotes round up.** Rounding down asks for less than the invoice, and a correct payment then looks short.
4. **Token amounts are `BigInt`**, sized with `decimalsFor(network, asset)`. Never `Number`.
5. **One open request per address.** Two on the same address cannot be told apart once paid. Where addresses are
   allocated, keep `UNIQUE (key_version_id, derivation_index)`. Solana is the exception: each link has its own
   reference.
6. **Ask before spending.** Broadcasting a transaction, on a test network too, needs the person's approval.
7. **Say what a service does, not who runs it**, and disclose identity checks first. No card, conversion or
   purchase provider is named on a page, document, receipt or message. Wherever a customer may be asked for
   documents, the screen says so before they pay or leave.

## Before calling something finished

```bash
npm run check        # TypeScript and cargo check; unused code is an error
npm test             # package, language and HTTP tests. No network
npm run test:server  # Rust tests
npm run build:web    # the pages; the server answers 503 until they exist
```

The HTTP suite runs against the built server, so build it first (`cargo build -p critorino-server`). A change to
the HTTP contract lands in both servers.

Passing checks do not mean a page works. If you changed something people see, open it, or say that you did not.

## Facts that catch people out

**Networks**
- USDC does not exist on TRON. `COIN_RAILS` in `packages/core/src/paylink.ts` lists what a customer may pay with.
- A network's `tokens` list is wider than what is sold on it: USDT on Base, Arbitrum and Polygon is watched so
  money sent there by mistake is found.
- Stablecoins on BNB Smart Chain have 18 decimals, not 6.
- Every EVM network shares one address per key, so a payment on the wrong EVM network can be recovered.
- Test networks use coin type 1 in derivation paths; Bitcoin mainnet uses 0. The key prefix says which: `zpub` is
  mainnet, `vpub` is testnet. Read it instead of assuming.
- testnet3 and testnet4 both use `tb1` addresses. This code uses testnet4.

**Reading the chain**
- Multicall3 returns zero, not an error, for a contract address with one wrong character. Contract checksums are
  verified when the server starts.
- A balance is not proof of payment: older money may already be there. Only what arrives after the request counts.
- Free public endpoints refuse `eth_getLogs` beyond a few dozen blocks, and plain ETH transfers emit no logs.
  History comes from Blockscout.
- Both halves of a move between your own addresses appear in history. They are shown as one internal move.

**Signing**
- `receiveWithAuthorization` requires `msg.sender == to`. Use `transferWithAuthorization` when a fee wallet relays.
- TRON transactions are built by a remote node, so each one is decoded and compared before signing.
- TRON has no payment URI. Its QR code is the bare address.
- Solana keys are all hardened, so addresses cannot come from a public key. The console lists them once from the
  phrase. Payments are confirmed by the link's reference, read with `maxSupportedTransactionVersion` 1 or higher.

## Style

- TypeScript for pages and shared code, Rust for the server and the app's core, another language only where a
  platform needs it. No plain JavaScript.
- Reasons go in `docs/`. Code comments are rare and one line.
- Full words in names: `derivationIndex`, not `derivIdx`.
- Errors say what happened and what to do, in words a customer understands.
- Changing an English text on a public page means changing its Spanish too; the build stops otherwise.
- Tests use no network. Phrases in tests are published BIP-39 vectors, never one that held money.
- No emoji.
