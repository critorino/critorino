# Swap BTC, SOL or LTC to Monero

Many exchanges don't sell Monero (XMR), so a swap is a common way to get it: send a coin you already have and receive XMR in your own
wallet, with no account. On 29 December 2026, 0.01 BTC became 1.1779 XMR.

[Swap 0.01 BTC to Monero](/swap#from=btc:btc&to=xmr:xmr&amount=0.01)

## What arrives

| You send | You receive | Below the market price |
|---|---|---|
| 0.002 BTC | 0.2280 XMR | 6.3% |
| 0.01 BTC | 1.1779 XMR | 3.2% |
| 0.05 BTC | 5.9280 XMR | 2.6% |
| 2 SOL | 0.2839 XMR | 5.6% |
| 10 SOL | 1.4576 XMR | 3.0% |
| 3 LTC | 0.2858 XMR | 5.4% |
| 15 LTC | 1.4646 XMR | 3.1% |
| 0.5 XMR | 0.003942 BTC | 4.0% |
| 2 XMR | 0.015914 BTC | 3.1% |
| 2 XMR | 762.02 USDT on TRON | 4.0% |

We asked for these estimates on 29 December 2026 and compared each one with the average market price at that moment. The last column
is the whole cost, Critorino's 1% included. Your wallet adds its own fee for sending.

**With Monero, small amounts cost much more in proportion.** If you can, make one larger swap and not several small ones.

## You need a Monero wallet first

Most wallets for Bitcoin, Ethereum or Solana can't hold XMR. Install one that supports Monero, write down its recovery words, and copy the
address it shows. A Monero address is long, about 95 characters, and starts with `4` or `8`. Copy it, and never type it by hand.

XMR that has just arrived stays locked for about 20 minutes. That is how the Monero network works, not a problem with the swap.

## Step by step

1. Open the swap from [BTC](/swap#from=btc:btc&to=xmr:xmr&amount=0.01), [SOL](/swap#from=sol:sol&to=xmr:xmr&amount=10) or
   [LTC](/swap#from=ltc:ltc&to=xmr:xmr&amount=3).
2. Paste your Monero address.
3. Add a refund address of your own wallet, in the coin you send.
4. Send the exact amount, and keep the reference until the XMR arrives.

## What stays private and what doesn't

Monero hides the amount and the two sides of its own transactions. The coin you send doesn't: anybody can see your Bitcoin, Solana or
Litecoin payment to the deposit address. The exchange service knows both addresses of the swap, and receives your IP address.

It also checks every deposit. Most swaps ask for nothing, but one that it flags
[can be asked for ID or where the coins came from](/guides/swap-crypto-without-kyc#when-they-can-ask-for-id). Hiding the origin of money is
against our [acceptable use](/acceptable-use) rules.
