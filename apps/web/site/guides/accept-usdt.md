# Accept USDT on your website

Put a payment link behind a button. Your customer sends USDT from their own wallet to your address, and the page tells
them when it arrives. You need a wallet and nothing else: no account, no code, no monthly fee.

```html
<a href="https://critorino.com/pay#to=tron:YOUR_TRON_ADDRESS&coin=USDT&amount=25.00&name=Acme">Pay with USDT</a>
```

Make it without writing it on the [request page](/request): paste your address, pick USDT and set the price.

## Choose the network first

USDT exists on many blockchains, and a customer who sends it on the wrong one can lose it. A Critorino link names the
network, shows only addresses of that network, and accepts USDT on these four:

| Network | Your address starts with | What the customer pays to send |
|---|---|---|
| TRON (TRC-20) | `T` | About 6.4 TRX. About 13 TRX if your address has never held USDT |
| Ethereum (ERC-20) | `0x` | Changes by the minute. Their wallet shows it first |
| BNB Smart Chain (BEP-20) | `0x` | A little BNB |
| Solana (SPL) | Letters and numbers, no `0x` | A little SOL |

The TRON figures are for a sender who has not staked TRX, which is most people. Someone who sends from an exchange pays
the exchange's own withdrawal fee instead. If your customers live in different places, add two networks to the same link and let each
one choose.

## Three mistakes that cost money

- **An empty wallet for fees.** To send USDT later you need the network's own coin: TRX on TRON, ETH on Ethereum. Keep
  a little there, or the USDT stays put until you do.
- **One address for two open orders.** You could not tell who paid. Use a new address for each order that is still
  open. On Solana you don't need to: each link carries its own reference.
- **Trusting a screenshot.** Look at your address on the blockchain, or let the [console](/open-source) do it.

## What to know about USDT itself

Tether, the company behind it, can freeze USDT at any address, and its terms say so. It is rare for a shop, but it means
USDT is not like Bitcoin, where nobody can. Circle can block USDC the same way.

One USDT aims to be worth one US dollar. In most countries you still declare it as income.

## Questions people ask

**Is there a fee?** Not from Critorino on a direct crypto payment. The customer pays the network's fee.
[All the fees](/guides/fees-and-limits).

**What if my customer has Bitcoin or another coin?** When your link has a TRON or Ethereum address, they can pay with it
and you receive USDT. The conversion's cost is inside the amount they see.

**Can they pay by card?** If you turn it on. You receive USDC on Polygon, and the card provider may ask your customer
for ID. [How card payments work](/guides/card-payments).

**Does it work with WooCommerce or Shopify?** Yes, with a link. [Steps for each](/integrations).

## Sources

Read on 22 December 2026: Tether's [supported networks](https://tether.to/en/supported-protocols/) and
[terms](https://tether.to/en/legal/), Circle's [USDC terms](https://www.circle.com/legal/usdc-terms), and TRON's pages on
[what a USDT transfer uses](https://developers.tron.network/docs/smart-contract-errors) and
[what that costs](https://developers.tron.network/docs/paying-for-resources).
