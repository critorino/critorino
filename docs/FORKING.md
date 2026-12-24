# Make it yours

The licence is MIT: change it, rename it, sell with it. The Critorino name and logo are not part of it, so a version you publish
needs its own. Nothing in the repository points at anyone's real wallet;
the addresses in the tests come from published example phrases.

## Your keys

Open the console and create a wallet, or watch one you have. Write the recovery phrase on paper, not in a note, a
screenshot or a synced password manager. It is the only thing that can move your money.

## Your address

Links made on your computer open at critorino.com unless you choose otherwise in **Settings**. To use your own
domain, follow [Where links open](./LINK-ADDRESS.md).

## Your name and look

| What | Where |
| --- | --- |
| Name in the pages | `apps/web/index.html`, `pay.html`, `request.html`, `buy.html`, `swap.html`: search for `Critorino` |
| Logo in the pages | Put your own `<svg>` in the three lines of `apps/web/src/lib/logo.ts` |
| Icons | Replace the files in `apps/web/public/`, `apps/server/icon.ico` and `assets/brand/`. Then remove `scripts/brand.ts` and its line in the `check` command of `package.json`: it draws the Critorino logo and would report yours as wrong |
| Colours, type and spacing | `apps/web/src/styles/tokens.css`. [DESIGN.md](../DESIGN.md) explains the system |
| Order prefix (`CRT-`) | `generateOrderNumber` in `packages/core/src/paylink.ts` |
| What the customer reads | `apps/web/pay.html` and `apps/web/src/checkout/`; Spanish in `packages/core/src/i18n.ts` |
| Android name and icon | `apps/android/AndroidManifest.xml`; `ic_launcher_rings.xml` and `ic_watch.xml` in `apps/android/res/drawable/` |

## Your coins and networks

Networks are in `packages/core/src/networks.ts`, and `COIN_RAILS` in `packages/core/src/paylink.ts` lists what a
customer may pay with. Remove an entry and it leaves the checkout and the console. Two facts to keep in mind:

- USDC does not exist on TRON.
- Every EVM network shares your address, so removing one from the checkout does not stop money arriving there.

For real volume, use your own blockchain endpoints instead of the free public ones:

```bash
CRITORINO_ETHEREUM_RPC=https://your-node.example,https://your-backup.example
```

## Cards, purchases and swaps

They use Critorino's services, which hold the provider accounts and keep a fee. Switch them off with
`CRITORINO_CARD_API=off`, `CRITORINO_RAMP_API=off` and `CRITORINO_SWAP_API=off`, or point those settings at services
of your own, with your own provider accounts and keys. Crypto payments need none of them.

## Keep these as they are

Each looks odd and prevents a real loss:

- **Quotes round up.** Rounding down asks for less than the invoice, and a correct payment then looks short.
- **Token amounts are `BigInt`.** Ordinary numbers lose digits at this size.
- **The server refuses to start on a wrong contract address.** A wrong one reads as an empty wallet, not an error.
- **Money older than a request never pays it.** The address may have been used before.
- **The phrase never leaves the device.** Not in logs, not in requests, not in "encrypted" storage on a server.

## Before real money

1. `npm test` and `npm run build:web`.
2. Pay yourself on a test network: `CRITORINO_CHAIN_ENV=testnet npm start`.
3. Serve the checkout over HTTPS, and open a link on a phone.
4. Create a new phrase for the real networks.
5. Take one small real payment and move it out again.

[Security](./SECURITY.md) explains what can go wrong and what the software does about it.
