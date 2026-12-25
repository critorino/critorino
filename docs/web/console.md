# Console

Source: `apps/web/index.html` and `apps/web/src/console/`. Built with the checkout by
`npm run build:web` into `apps/web/dist`, served at `/` by `critorino-server` or Cloudflare Pages (`docs/DEPLOYMENT.md`). Static hosts get the
checkout alone (`npm run build:checkout`), so the console is never published there.

## Files

| File | Job |
| --- | --- |
| `storage.ts` | The encrypted vault: create, open, save, back up, restore, erase |
| `home.ts` | The first screen without a wallet: Request, Buy and Swap, and what was done on this device with its status |
| `gate.ts` | The optional wallet and unlocking: create, connect keys or a phrase, restore a backup, choose protection |
| `context.ts` | The open console's state, debounced saving, price and balance refresh, shared formatting |
| `views/exchange.ts` | Buy and Swap: the public forms (`src/exchange`, markup in `parts/`) with this wallet's addresses filled in |
| `scan.ts` | Addresses from the public keys, and balance reading per chain with a gap limit, retries and a per-network deadline |
| `move.ts` | Send: one list of coins with their network, an amount or all of it; check (dry run), confirm, send; the phrase or key is cleared afterwards |
| `signing.ts` | How a form signs: the phone's screen, the saved key or the 12 words. Shared by moving funds and paying a list |
| `saved-keys.ts` | A spending key kept on this device: on a computer sealed with its own password (`packages/core/src/spending.ts`), on the phone shown only |
| `dialogs.ts` | The confirm dialog and backdrop closing |
| `views/*.ts` | One file per screen: overview, treasury, payments, payouts, exchange, activity, keys, settings |
| `main.ts` | Navigation, refresh, hide balances, lock and the idle lock |

Shared pieces live in `apps/web/src/lib/` (DOM helpers, tables, QR, site config) and
`packages/core` (vault encryption, address allocation, links, invoices, receipts).

## The vault

Everything the console remembers (public keys, payment requests, last balances, settings) is one
JSON document, encrypted with AES-256-GCM through the browser's Web Crypto API and stored in
`localStorage` under `critorino.vault.v2`. No library is involved.

| Protection | Key | Opens |
| --- | --- | --- |
| Passphrase (default) | PBKDF2-SHA-256, 600,000 iterations, 16-byte salt | When the passphrase is typed; locks after 15 idle minutes |
| No passphrase | A non-extractable AES key held in IndexedDB | Without asking; anyone using this device (on a computer, this browser profile) can open it |

A sealed vault with fewer than 100,000 iterations, or a passphrase vault with no key settings, is
refused when read, so a tampered file cannot weaken its own protection.

One tab at a time has the console (`one-tab.ts`), because each tab keeps the whole vault in memory and saves all of it.
Opening it in another tab saves and closes it in the first one, and moves it there. While money is being sent it neither
moves nor locks by itself: what was sent is written down after each transfer, so that nobody is paid twice.

The backup file is the same document sealed with its own passphrase. It holds public keys, never
a phrase. Restoring it on another device asks for that passphrase, then for a new protection.

## Keys and reserved addresses

The console stores only the three account public keys and, for Solana, a list of public addresses.
Private keys and extended private keys are refused on connect.

Solana addresses are listed once while the phrase is present: on creating a wallet, on connecting
with a phrase (20 addresses), or later under Keys, "Watch Solana addresses" (1 to 1,000). A
watch-only wallet can paste the list instead. When every listed address is taken, a Solana-only link
is refused with a pointer to list more.

A wallet created in the console starts payment links at address 2: address 0 pays network fees
when tokens are moved, and a card payment arrives as USDC on Polygon at its link's own address number. A connected wallet starts at 1
by default, and you can change it.

## Address allocation

Settings choose between two strategies (`packages/core/src/allocation.ts`):

- **fresh**: one past the highest address any request has used, skipping addresses that hold
  funds or have an open request.
- **pool**: the lowest free address in a fixed set. It needs a balance reading first, and refuses
  when every address in the set is busy rather than reusing one.

Both refuse to put two open requests on one address. A manual address number under "More options"
is checked the same way.

## The address list

Treasury (`views/treasury.ts`) works its addresses out from the public keys, a page at a time, so it needs no connection and shows
them at once: the first 100, up to 10,000, or any single number. Balances fill in as each network answers. The automatic reading
covers the first 25 and goes on while it finds money. "Read these balances" reads the addresses on the screen beyond that; one that
holds money is read on every refresh from then on. Solana lists only what the recovery phrase gave, and Monero shows no balance.

## Balance reading

Refresh reads prices, then every watched network at the same time, then transaction history. Most networks are asked about many
addresses in one question: a multicall contract on the EVM networks and TRON, and ten accounts per call on Solana, where a token is
read at the owner's associated address because free services no longer look accounts up by owner. Bitcoin is one question per
address, and is given up after three failures. Per network it walks addresses from 0 and stops after the configured run of empty addresses (default 20) or at the
configured maximum (default 1000). Addresses with open requests are always read. Each read is
retried three times; one that still fails is shown as unknown and listed, never counted as zero.
A network that takes longer than 90 seconds stops and reports how far it got.

Transaction history is not stored; it is read again on each refresh: the 40 addresses handed out last on each network, and
those of every request still worth watching (`worthReading`: a week after it is paid, a month after it expires, three months
without a deadline). Tokens are recognised by their contract, never by their name, because anyone can make a token called
USDT. Transfers of nothing are left out: they are sent to put a lookalike address in your list. An address that cannot be read
is tried once more, then reported, and the others still count.

## Request statuses and refunds

Each request's status comes from `settle` in `packages/core/src/invoices.ts`. Below it the list shows what arrived.

| The request is for | Paid when |
|---|---|
| An amount of a coin | At least 99.9 % of it arrived (`isEnough`, the same rule as the checkout). More than 100.1 % is shown as extra |
| Dollars, paid in USDC or USDT | What arrived is worth at least 99 % of the price. The checkout asks for a little more or less of these, by their price of the minute |
| Dollars, paid in a coin that moves | At least 97 % by the coin's price on the day the request was made, or today's. Less than that is **Check by hand**, with what arrived and about how much it should have been |
| Either, by card | The payout reached the least a card payment can leave (`cardFloor`) |

**Check by hand** also means that the right coin came on a network the link did not offer, or that an address never used
before holds money and no movement explains it. Once a request is paid that is written down, so it stays paid when its payment
is too old to be read. A payment is late when what came in time was not enough: five minutes after the deadline, or two hours on
Bitcoin, where a payment is dated by the block it entered.

"Send back" appears for overpaid, underpaid and late requests. It opens Send with the network,
coin and amount filled in (`refundFor`: the excess when overpaid, everything received otherwise)
and names the sending address for reference only. The destination stays empty on purpose: a
payment from an exchange comes from the exchange's address, and a refund sent back there can be
lost, so ask the customer for an address they control. The amount is drawn from the watched addresses
like any other move, and the network fee comes from your funds.

## Moving funds

1. Choose the source: the watched wallet (needs the recovery phrase) or another key (needs that
   address's private key or WIF).
2. Choose network, asset, destination (typed twice) and an amount, or leave it empty for everything.
3. **Check** runs the transfer as a dry run against the network and shows what would move and the
   fee. Nothing is sent.
4. **Send** asks for confirmation, then signs in the tab and broadcasts. Changing any field after
   the check disables Send until it is checked again.

Guards on the way:

- The phrase must derive the exact watched addresses being spent, or nothing is signed.
- With an amount, the smallest balances are used first and each address sends only its share.
- EVM: each transfer offers at most twice the network's base fee plus the tip, and that same amount is set aside for it, so a
  fee that rises on the way cannot leave it short. The check shows the most it can cost. When the network asks for more than
  1.5 times what the check saw, nothing is sent until you check again.
- EVM: Base also charges for writing on Ethereum, and Arbitrum counts it as gas. Both are part of what is set aside. If the
  first public endpoint does not answer, the next one is used.
- Tokens: gas comes from address 0, and the check adds up whether it has enough for every transfer. On TRON the check simulates the transfer and works out what it burns with the
  network's own prices (`tronFee`). Addresses that lack TRX are funded from address 0 first, with a tenth more than
  they need, and you check again once that confirms.
- A result is never better than what is known. "Sent, not confirmed" is not in a block yet. "Unsure" was handed over and
  no answer came back, so look at the blockchain before sending it again.
- Bitcoin: the fee rate is read from the network, or must be typed when it cannot be read.
- Solana: Check runs each transfer through the network's simulator. Tokens are paid for by address
  0, which also pays the rent for the recipient's token account if it has none. The phrase must
  give the same address 0 as the stored list.
- The phrase and pasted keys are cleared when the send ends or the dialog closes.

Send takes every funded address, or the smallest set that covers the amount. It does not let you pick
addresses one by one.

## Paying several people

Payouts takes a list, one person on each line: address, amount and, if you like, a name, with commas, semicolons or tabs
as a spreadsheet pastes them. With tabs or semicolons the amounts can use a decimal comma, as in "1.250,50". It pays them from one of your addresses, for the exact amounts, with one approval.

- **Before.** A line without a valid address or amount is named with its number. So is an address that appears twice, and
  "1.250,00", which could be read as 1.25. **Check** asks the network about every line and compares the balance with the
  total and all the fees. If someone in the list got the same amount in the last 20 hours, it says so.
- **During.** Bitcoin pays the whole list in one transaction. The other networks pay one person at a time, and each line is
  written down before it leaves (`onLine` in `packages/chains/src/payout.ts`).
- **After.** Each line is sent, failed or unsure. Only lines that surely did not leave can be loaded to try again. A line
  cut off by a closed page or a lost answer counts as unsure.
- **Repeating.** A saved list can be due every week or month. The console says so on the Overview. It never pays by itself.

Lists and past payouts are kept in the vault, and go into its backups. The rules are in `packages/core/src/payouts.ts`.

**On a later day** (`views/scheduled.ts`, `packages/chains/src/schedule.ts`): the list is signed for one day or for the next
ones, and the hosted service sends it with the API key of a shop that has a license. Only signatures leave the console. Each is a USDC
transfer the token refuses before its day (EIP-3009), so it works on Base, Arbitrum and Polygon only. It asks for the 12 words even
when a key is saved, because the daily limit of a saved key could not watch over a later day. The phone cannot do it yet: its core
signs approved transfers only. The API key is kept in the vault.
A list has at most 200 people. On the phone, the approval shows every line, and the signing core signs each one once,
for exactly that person and amount.

## Without a wallet

Requesting, buying and swapping need only an address that the person pastes, so they are the first thing the app
offers. On the person's own device (the apps, or a server that answers `console: true` in `/api/config`), what they
did is remembered in `critorino.recent.v1`: the link, the amount and what each address held when the request was made.
The first screen reads the addresses again while it is open and says "Part paid", "Paid" or, when the price was in
dollars and the coin's own price moves, "Money arrived". A public site remembers nothing unless asked. The rules are in
`packages/core/src/recent.ts`.

The phone and the Windows app also watch those requests while they are closed (`watch.html`, `src/watch/main.ts`).
