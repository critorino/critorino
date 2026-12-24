# Accept crypto on WooCommerce

Install the free Critorino plugin and paste your wallet's public key. Customers choose crypto at checkout and pay from
their own wallet, the money goes straight to yours, and the order moves to "processing" by itself. The shop opens no
account and shows no ID.

It takes BTC, ETH, BNB, SOL, USDC and USDT. Direct crypto payments have no Critorino fee.

## Set it up

You need WordPress 6.5 or later, PHP 8 and WooCommerce.

1. Download `critorino-woocommerce-<version>.zip` from the [latest release](https://github.com/critorino/critorino/releases/latest).
2. In WordPress, open **Plugins, Add plugin, Upload**, choose the file and activate it.
3. Open **WooCommerce, Settings, Payments, Critorino** and turn it on.
4. Paste your wallet's extended public key (`xpub`, or `zpub` for Bitcoin) or your receiving addresses. If your prices are not in
   dollars, write how much a dollar is worth in your currency.
5. Save, then buy something cheap from your own shop to try it.

It works with the block checkout and the classic one, in English and Spanish. The code is open source under the MIT licence.

## Public key or addresses?

| | Public key | Addresses |
|---|---|---|
| Customers who can pay at the same time | Any number | One per address |
| What the service can see | Every payment to that account | Only those addresses |
| Can it spend your money? | No | No |

Never paste a recovery phrase or a private key. The plugin refuses one before it is saved, and nobody from Critorino asks for it.

## What happens to each order

| The customer | The order |
|---|---|
| Pays the right amount | Moves to "processing", usually in one or two minutes. Bitcoin takes ten or more |
| Pays too little, or late | Goes on hold, with a note that says how much arrived. You decide |
| Pays too much | Moves on, and the note says so |
| Never pays | Stays unpaid. Nothing was charged |

## What it does not do

- **Take money by itself.** A crypto payment is sent by its owner each time, so it does not work with automatic
  subscriptions. To sell those, [each customer pays to renew](/guides/subscriptions-and-credits).
- **Reverse a payment.** To refund, ask the customer for an address and send the money from your wallet. The address it came
  from may belong to an exchange.
- **Tell us who bought.** It sends the order's number, its total in dollars and the address of its "order received" page. The
  customer's name, email, address and products stay in your shop.

## Questions people ask

**Can customers pay by card too?** If you turn it on. You receive USDC on Polygon, with one service fee per card
payment, and the card provider may ask your customer for ID. [How it works](/guides/card-payments).

**What if a customer has another coin?** With a TRON or Ethereum address in your settings, they can pay with Monero, Litecoin and others,
and you receive USDT.

**Can I do it without the plugin?** Yes, with a manual payment method that shows a payment link.
[The steps, and the code](/integrations#4-store-platforms).

**What about Shopify?** The same page has the steps for it.

## Sources

The plugin's own [readme and code](https://github.com/critorino/critorino/tree/main/integrations/woocommerce), read on 24 December 2026.
