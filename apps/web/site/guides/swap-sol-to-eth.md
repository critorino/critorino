# Swap SOL to ETH, or ETH to SOL

Solana and Ethereum are separate networks, so a wallet can't send SOL to an Ethereum address. In a swap you send SOL and receive real
ETH in your own wallet. On 29 December 2026, 10 SOL became 0.37837 ETH.

[Swap 10 SOL to ETH](/swap#from=sol:sol&to=eth:eth&amount=10). You connect no wallet and open no account.

## What arrives

| You send | You receive | Below the market price |
|---|---|---|
| 2 SOL | 0.07559 ETH | 1.9% |
| 10 SOL | 0.37837 ETH | 1.8% |
| 50 SOL | 1.89182 ETH | 1.8% |
| 10 SOL | 0.37830 ETH on Base | 1.8% |
| 0.1 ETH | 2.547 SOL | 1.8% |
| 0.5 ETH | 12.751 SOL | 1.7% |
| 10 SOL | 0.012069 BTC | 2.3% |
| 2 SOL | 115.21 USDT on TRON | 3.4% |
| 10 SOL | 584.14 USDT on TRON | 2.0% |

We asked for these estimates on 29 December 2026 and compared each one with the average market price at that moment. The last column
is the whole cost, Critorino's 1% included. Your wallet adds its own fee for sending.

## A swap or a bridge?

A bridge moves a token between networks, and what arrives can be a copy: "ETH" that lives on Solana. Many shops and wallets don't
take that copy as ETH.

| | This swap | A bridge |
|---|---|---|
| What arrives | ETH on Ethereum or Base, or SOL on Solana | Depends on the bridge: the coin, or a copy of it |
| Connect a wallet | No, you send to an address | Yes, and you approve what it does |
| Who holds the coin meanwhile | The exchange service, for minutes | The bridge's program |
| Cost | About 2% in this test | Often less |

If you already use bridges and check what you approve, one can be cheaper.

## Ethereum or Base?

Both hold real ETH, and your address is the same on the two. Fees on Base are far lower, but the person or app you will use must
accept Base. If you are not sure, choose Ethereum.

## Step by step

1. Open [SOL to ETH](/swap#from=sol:sol&to=eth:eth&amount=10) or [ETH to SOL](/swap#from=eth:eth&to=sol:sol&amount=0.1).
2. Paste the address that receives. For ETH it starts with `0x`.
3. Add an address of your own wallet for a refund, in the coin you send.
4. Send the exact amount. Leave a little SOL in your wallet for the next fee.

Most swaps ask for no ID. [One that is flagged can](/guides/swap-crypto-without-kyc#when-they-can-ask-for-id).
