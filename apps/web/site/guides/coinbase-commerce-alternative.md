# A Coinbase Commerce alternative where you keep the money

Coinbase Commerce closed on 31 March 2026. Its successor keeps your money in a Coinbase account and takes companies
from the United States and Singapore. With Critorino, payments go to a wallet only you control, from any country, with
no account.

## Side by side

| | Coinbase Commerce, until March 2026 | Coinbase Business | Critorino |
|---|---|---|---|
| Who holds the money | You | Coinbase | You |
| Who can use it | Open worldwide | Companies in the United States and Singapore | Anyone |
| What the seller shows | No business check | The company and its owners are verified | Nothing |
| Fee on a crypto payment | 1% | 1% | 0% |
| Hosted checkout | Yes | Yes | Yes |

## What works differently

- **A link is the order.** There is no dashboard with us. To see all your orders in one place, run the free
  [console](/open-source)<!--api--> or use the [payments API](/api)<!--/api-->.
- **You choose the addresses.** Commerce made one for each order. Here you give one address per open order, or the
  console does it for you.
- **Coins:** BTC, ETH, BNB, SOL, USDC, USDT and XMR. Customers can also pay with other coins, and you receive USDT.
- **Cards** are an option on the same link, for one service fee. The card provider may ask your customer for ID.
- **Refunds** are payments you send back, as they were before.
<!--api-->- **Webhooks:** the [payments API](/api) calls your server when money arrives. A key needs no account.
<!--/api-->
## Move in three steps

1. **Pick the wallet that will receive the money.** One you hold the recovery phrase for, not an exchange account.
2. **Make a link** on the [request page](/request) and pay it yourself with a small amount.
3. **Replace the old button.** If your code creates orders, build the link there:
   [every field is documented](/developers).

If you still have money in an old Commerce wallet, its recovery phrase is what controls it. Never type that phrase into
a website, whoever is asking.

## When something else fits better

- **BTCPay Server**: free and open source, for people who want to run their own server and mostly take Bitcoin.
- **CoinGate**: pays out euros, pounds or dollars to a bank. It verifies your business and charges 1%.
- **Coinbase Business**: if your company is in the United States or Singapore and you want Coinbase to hold the money.

## Sources

Read on 22 December 2026: Coinbase's pages on [moving from Commerce](https://help.coinbase.com/en/transitioning-from-coinbase-commerce-to-coinbase-business)
and [Coinbase Business](https://www.coinbase.com/business), [BTCPay Server](https://btcpayserver.org/), and CoinGate's
[prices](https://coingate.com/pricing).
