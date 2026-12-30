# Fees and limits

A direct crypto payment has no Critorino fee. A card payment has one service fee, 6% today, plus the card
provider's own fee. This page has what each kind of payment costs, and every limit.

## What each payment costs

| How your customer pays | You pay | Your customer pays |
|---|---|---|
| In the coin you asked for | Nothing | Their network's fee |
| With another coin they hold | Nothing | The conversion's cost, already inside the amount they see |
| By card, and you cover the fee | 6% today, and always between 5% and 10% | The card provider's own fee, usually 3.5% to 7% |
| By card, and they cover the fee | Nothing | The service fee, added to the total, and the card provider's fee |

Before the customer leaves for the card provider's page, the checkout shows the card total, and the service fee if they
cover it. The provider shows its own fee there, before they pay.<!--exchange-->

Someone who buys crypto with a card or swaps coins for themselves sees one amount: what arrives, with every fee
already taken out. Details lists them, Critorino's included, before they start.<!--/exchange-->

Critorino earns from cards, conversions, card purchases and swaps. It earns nothing from a direct crypto payment.

## A $100 sale

| How it is paid | Your customer is charged | You receive |
|---|---|---|
| Crypto | $100.00, plus their network's fee | $100.00 |
| Card, you cover the fee | $100.00, plus the card provider's fee | $94.00 |
| Card, they cover the fee | $106.39, plus the card provider's fee | $100.00 |

Card sales arrive as USDC on Polygon. These figures use today's 6%; the request page shows the current one when you turn cards on.
Some card providers take their own fee out of the payment instead of adding it. Then you receive between 3.5% and 7%
less, and a dollar or more less on small sales ([what we saw](/guides/card-payments#step-by-step)).

## Who may be asked for ID

| | Asked for ID? |
|---|---|
| You, the seller | Never |
| Someone paying in the coin you asked for | Never |
| Someone paying with another coin | Rarely, when the conversion service questions a payment |
| Someone paying by card<!--buy-->, or buying crypto with one<!--/buy--> | They may be. The card provider decides, by country and amount |

## Smallest and largest payments

| | Smallest | Largest |
|---|---|---|
| Direct crypto payment | No minimum from us. Bitcoin itself refuses very small amounts | No limit |
| With another coin | Depends on the coin, and is shown before sending | $5,000 |
| Card payment | From $2 to $20 or more, depending on the customer's country | $10,000 |

<!--buy-->
Buying crypto with a card starts at about 10 and goes up to about 15,000 in the buyer's currency.<!--/buy--><!--swap-->
Swap limits change with each pair of coins and appear next to the rate.<!--/swap--><!--exchange-->
The exchange service decides which countries it accepts.<!--/exchange-->

## Payment links

- A link has no deadline unless you set one.
- A dollar price is converted when the customer opens the link, and that price holds for 15 minutes.
- A payment is complete when at least 99.9% of the amount has arrived. Less is shown as a partial payment.
- An order can list up to 25 items. A link longer than about 2,000 characters still works but gets no QR code.
- One address can wait for one payment at a time, because two could not be told apart. Solana is the exception.<!--api-->

## Payments API

| | Free | With a license |
|---|---|---|
| Payments, products, notices, your own look | Yes | Yes |
| Customers with a subscription or credits | 10 | All of them |
| Monthly report in your own money | No | Yes |<!--domains-->
| Your own web address for the checkout | No | Yes |<!--/domains--><!--payouts-->
| Payouts signed now and sent on their day | No | Yes |<!--/payouts-->
| Finished payments are kept for | 30 days | 365 days |

A key costs nothing and needs no account. Every key can make 200 payments a day and have 100 waiting at the same time; if
you sell more, ask [support](/support). A license lasts a number of months: you pay once and nothing renews. Its prices
are in [your shop](/shop) while licenses are on sale.<!--/api-->

## What never happens

- **We don't hold your money.** There is no balance with us, no payout day and nothing to freeze.
- **We can't reverse a payment.** A refund is a new payment that you send.
- **We don't renew subscriptions.** Your customer has to approve every payment.
- **We don't file your taxes.** You are the seller, so sales tax and invoices are yours.
