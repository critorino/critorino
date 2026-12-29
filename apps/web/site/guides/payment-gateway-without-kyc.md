# A payment gateway without KYC for the seller

You can take crypto and card payments without showing ID, registering a company or opening an account. The money goes to your own
wallet, so there is no balance with us that would need a verified owner. A customer who pays by card may be verified by the card
provider.

## Who is asked for ID

| | Asked for ID? |
|---|---|
| You, the seller | Never. No name, email, documents or company papers |
| A customer who pays in the coin you asked for | Never |
| A customer who pays with another coin | Rarely, when the conversion service questions a payment |
| A customer who pays by card | They may be. The licensed card provider decides, by country and amount |

The card provider can ask your customer for a photo ID or passport, a selfie, proof of address or a tax number. Neither you nor
Critorino sees those documents. Say it before the checkout, because a surprise at that point loses sales:

> Card payments are handled by a licensed provider, which may ask for your ID.

## From cards to crypto in your wallet

1. Get the address of a wallet that you control. For card sales it has to receive USDC on Polygon.
2. Make a [payment link](/request) with your price, and tick "Also accept cards".
3. Send the link, or put it behind a button on your page.
4. Your customer pays with crypto, or by card on the provider's page. Either way it arrives at your address.

If you would rather start with a wallet and see payments arrive in one place, [the app](/download) for Windows, Linux or Android
does both. For a shop there is a [WooCommerce plugin](/guides/woocommerce-card-payments), and for your own code an
[API](/integrations).

## What it costs

| A $100 sale | You receive |
|---|---|
| Crypto | $100.00 |
| Card, you cover the service fee | $94.00, or about $87 to $91 when the card provider takes its own fee out of the payment |
| Card, your customer covers the service fee | $100.00, or 3.5% to 7% less in that same case |

The service fee on cards is 6% today and always between 5% and 10%. The card provider's own fee is usually 3.5% to 7%. A normal
card processor costs less, so use one if it accepts you. [Every fee and limit](/guides/fees-and-limits).

## What "without KYC" does not mean

- **It does not make a sale legal.** What you sell has to be allowed where you and your customer are, and by our
  [acceptable use](/acceptable-use) rules.
- **It does not replace taxes.** You are the seller, so what you earn and the invoices are yours to declare.
- **It is not invisible.** A blockchain is public. Anyone with your address can see what it received.
- **Your bank is another matter.** To turn crypto into money in a bank account you use an exchange, and the exchange will
  ask you for ID.

## When to choose something else

- You charge a monthly subscription that has to renew by itself. Here the customer approves every payment.
- Most of your sales are under $20. In many countries the smallest card payment is higher.
- You need the money in your bank, in your own currency, with no extra step.
