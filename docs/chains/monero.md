# Monero

Critorino receives Monero and does not send it. A link can ask for XMR, your console sees the payment, and you spend it
from a Monero wallet opened with 25 words that come from your 12.

Source: `packages/chains/src/monero.ts` (keys, addresses, reading a transaction, proofs), `monero-node.ts` (public nodes),
`monero-watch.ts` (following requests), `apps/web/src/console/monero.ts` (the console).

## Keys

From the 12 words, as hardware wallets do it: BIP-32 on secp256k1 at `m/44'/128'/0'/0/0`, Keccak-256 of that private key
reduced to a scalar is the spend key, and Keccak-256 of the spend key is the view key.

| Kept on the device | What it can do |
|---|---|
| Private view key | See what arrives. It cannot spend |
| Public spend key | Make addresses |
| The 12 words, the private spend key | Never kept |

Address 0 is the wallet's main address and starts with 4. Every link gets a subaddress of its own (`0, n`), which starts with
8. Nobody can tell that two of them belong to the same wallet.

A wallet made elsewhere can be watched with its main address and private view key. The console checks that they belong
together and refuses a spend key.

## Seeing a payment

1. The console works out which block came before the oldest open request, and reads from there to the newest. A payment link
   of an hour means about 50 blocks and 2 MB. The whole chain is never read, so there is no balance: your Monero wallet has it.
   What was read is kept, so the next time it goes on from there. A request is looked for until a day after its deadline, or
   for four days if it has none.
2. For each transaction it computes the secret that sender and receiver share, with the view key, on the device.
3. The amount counts only if it matches the commitment the network checked. A sender can write any number, but cannot make
   that add up.
4. A payment waiting for a block shows as detected. In a block, it is paid. Until it is ten blocks deep it is asked about again.

Not counted: money its sender locked until a later date, and a second payment to the same one-time key, of which only one can
ever be spent.

## Nodes

The browser and the apps ask public nodes that allow web pages. They are in `packages/core/src/networks.ts`.

- **What a node learns:** that your internet address read recent blocks. Not which payment you look for, and never a key.
- **What a node could do:** leave out a payment, or make one up. Each transaction is hashed and compared with its id, and one
  that pays you counts only when a second node has it in a block too.

Your own node works if it was started with `--restricted-rpc --rpc-access-control-origins=*` and answers over HTTPS.

## At the checkout

The customer's page cannot see a Monero payment and says so. A customer who wants to show that they paid can paste the
transaction ID and the transaction key, which their wallet has. The page checks both against the seller's address. The key
proves one payment, moves nothing and stays in their browser. Exchanges usually do not give it.

When the network has the payment and has not confirmed it, the page asks about the same two codes every minute, also after it is opened
again, until it is in a block. The customer's browser keeps them for that, for up to three days.

## When Monero changes its format

It does every few years. The reader stops with "Update Critorino" at anything it does not know, instead of missing payments
in silence.

## Tests

`packages/chains/test/monero.test.ts` compares the keys with the values in the test suite of a hardware wallet's Monero app,
and reads three real donations to the Monero project, whose view key is public. `tests/browser/monero.spec.ts` goes from a
link to a paid request, and through the customer's proof.

There is no test network here: no public one answers web pages.
