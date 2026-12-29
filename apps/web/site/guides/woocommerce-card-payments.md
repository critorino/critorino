# Take cards in WooCommerce and receive USDC

Your customer pays by card on a licensed provider's page, and USDC arrives at your own Polygon address. The shop opens no
merchant account and shows no ID. In exchange it costs more than a normal card processor, and your customer may have to
show theirs.

## When it is worth it

| Your shop | Better choice |
|---|---|
| Is in a country your card processor accepts | That processor. It costs less and the customer pays in one step |
| Is somewhere it doesn't: WooPayments [does not list](https://woocommerce.com/document/woopayments/compatibility/countries/) Argentina, Brazil, Chile, Colombia, Mexico or Peru | This, or a local processor |
| Already takes crypto, and some customers only have a card | This, on the same checkout |
| Sells for less than about $20 | Crypto alone. The card minimum in many countries is higher |

## What a $100 order costs

| | WooPayments, shop in the United States | Card through Critorino |
|---|---|---|
| Your customer is charged | $100.00 | $100.00, plus the provider's 3.5% to 7% |
| You receive | $96.80 | $94.00 |
| It arrives | In your bank account | As USDC, in your wallet |
| If the customer disputes the payment | The $100.00 and a $15.00 fee are taken from your account while it is decided | Nothing is taken from you |
| Who shows ID | You, to open the account | The customer, if the provider asks |

Some card providers take their fee out of the payment instead of adding it. Then you receive between 3.5% and 7% less
([what we saw](/guides/card-payments#step-by-step)).

## Turn it on

1. [Install the plugin](/guides/woocommerce-crypto-payments#set-it-up), if you haven't yet.
2. In **WooCommerce, Settings, Payments, Critorino**, paste your address or public key in the first field, the one for Ethereum
   and Polygon. Card sales arrive there.
3. In **Cards**, choose who pays the service fee: you, or the customer.
4. Save. The payment page now offers a card next to the coins, and says that the provider may ask for ID.

USDC on Polygon needs a wallet you control. If yours is an exchange account, check first that it accepts USDC on that network.

## Tell your customers

One line on the product page or in the cart avoids most surprises:

> Card payments are handled by a licensed provider, which may ask for your ID.

If the customer covers the fee, say so before the checkout too. A total that grows at the last step loses sales.

## What to expect

- **Some people will stop at the ID check.** Keep crypto on so they have another way to pay.
- **Some banks refuse** card payments related to crypto, or treat them as a cash advance. A debit card avoids that charge.
- **Refunds are yours to send**, in crypto. Decide how before you sell.
- **Cards work with real payments only.** With the plugin in test mode they are not offered.

What you sell still has to be legal where you and your customer are, and allowed by our [acceptable use](/acceptable-use)
rules and the card provider's.

## Sources

Read on 27 December 2026: WooPayments' [countries](https://woocommerce.com/document/woopayments/compatibility/countries/),
[fees](https://woocommerce.com/document/woopayments/fees-and-debits/fees/) (2.9% + $0.30 for a US card) and
[disputes](https://woocommerce.com/document/woopayments/fraud-and-disputes/managing-disputes/). Our own figures are on
[fees and limits](/guides/fees-and-limits).
