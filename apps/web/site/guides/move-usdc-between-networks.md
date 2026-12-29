# Move USDC between Solana, Ethereum and Base

USDC on Solana and USDC on Ethereum are the same dollar on two separate networks. A normal transfer can't cross from one to the other. You
can swap: send USDC on one network and receive it on another, with no wallet to connect.

[Move 100 USDC from Solana to Base](/swap#from=usdc:sol&to=usdc:base&amount=100)

## What arrives

| You send | You receive | Whole cost |
|---|---|---|
| 100 USDC on Solana | 98.06 USDC on Ethereum | 1.9% |
| 500 USDC on Solana | 491.09 USDC on Ethereum | 1.8% |
| 100 USDC on Solana | 98.14 USDC on Base | 1.9% |
| 500 USDC on Solana | 491.09 USDC on Base | 1.8% |
| 100 USDC on Base | 97.74 USDC on Solana | 2.3% |
| 500 USDC on Base | 490.29 USDC on Solana | 1.9% |
| 500 USDC on Ethereum | 490.29 USDC on Solana | 1.9% |
| 500 USDC on Solana | 489.64 USDT on TRON | 2.1% |
| 500 USDC on Ethereum | 490.19 USDT on TRON | 2.0% |
| 500 USDT on TRON | 489.95 USDC on Solana | 2.0% |

We asked for these estimates on 29 December 2026. Every fee is already taken out of the amount, Critorino's 1% included. Your wallet
adds its own fee for sending.

## Cheaper ways, if you can use them

- **An exchange where you have an account.** Deposit USDC on one network and withdraw it on the other. You pay only the withdrawal.
- **A bridge that supports real USDC.** You connect a wallet and approve the transfer. It often costs less than 1%. Check that what
  arrives is USDC and not a copy with a similar name.

A swap is for when you have neither, or when you also want to change USDC into another coin, such as USDT on TRON.

## Step by step

1. Open the swap: [Solana to Ethereum](/swap#from=usdc:sol&to=usdc:eth&amount=100), [Solana to Base](/swap#from=usdc:sol&to=usdc:base&amount=100),
   [Base to Solana](/swap#from=usdc:base&to=usdc:sol&amount=100) or [USDC to USDT on TRON](/swap#from=usdc:sol&to=usdt:trx&amount=500).
2. Paste the address that receives. On Ethereum and Base it starts with `0x`. On Solana it is letters and numbers.
3. Add an address of your own wallet for a refund, on the network you send from.
4. Send the exact amount, on exactly the network the page names.

To send USDC you need the network's own coin for the fee: SOL on Solana, and ETH on Ethereum and Base.

## Avoid it next time

Ask to be paid on the network you use. A [payment link](/request) shows your customer only the networks you choose, so the money
arrives where you want it.

Most swaps ask for no ID. [One that is flagged can](/guides/swap-crypto-without-kyc#when-they-can-ask-for-id).
