# What happens when your customer pays by card

They pay on a licensed card provider's page. The provider turns the payment into USDC, and it arrives at your own
Polygon address. You open no account and show no ID. Your customer may have to.

## Step by step

1. **They pick Card at your checkout.** The page shows the card total, who covers the service fee and a note about ID checks.
2. **They go to the card provider's page.** It carries the provider's own name, and it asks for an email for the receipt.
3. **The provider may check who they are.** This happens before any money moves.
4. **They pay.** The provider shows its own fee first, usually 3.5% to 7%. Some add it to the total, and others take it out of it.
5. **USDC arrives at your address.** The service fee is split off on the way, so nobody sends you a bill.

The checkout then shows "Payment received". On a $100 order you receive $94.00 if you cover the service fee. If your
customer covers it, they are charged $106.39 and you receive $100.00.

Those figures are for providers that add their fee. When a provider takes it out, less arrives. On 24 December 2026 one of
them kept 3.5% of a $100 payment and another 6.8%, so of a $100 order that you cover you would receive about $90.70 or
$87.60. The payment still counts as complete.

Some providers let the buyer change the amount on their page. If somebody pays less, the order shows as underpaid and
nothing is handed over. The money still reaches you.

## What the provider may ask for

A photo ID or passport, a selfie, proof of address, or a national ID or tax number. It may also check that the name
and billing address match the card. It depends on the provider, the country and the amount.

You and Critorino never see those documents. We can't approve a check, speed it up or change its result.

Tell customers before they reach the checkout. One line is enough:

> Card payments are handled by a licensed provider, which may ask for your ID.

## Why a card payment can fail

- **The amount is too small.** The minimum goes from $2 to $20 or more, depending on the customer's country. The
  checkout says so, and they can still pay with crypto.
- **Their bank says no.** Some banks block card payments related to crypto.
- **Their bank calls it a cash advance.** [Most credit card issuers](https://www.bankrate.com/credit-cards/rewards/buying-cryptocurrency-with-credit-card/)
  that allow these payments bill them that way, with a fee and interest from the first day. A debit card avoids it.
- **They stop at the ID check.** Some people will. Keep crypto on the same link so they have another way.
- **They leave halfway.** An unpaid card payment closes after 24 hours, and nothing was charged. They can start
  again from the same link.

## After you are paid

- **No chargeback reaches you.** What you received is a blockchain transfer, and nobody can pull it back.
- **Refunds are yours to send**, and the fees already paid don't come back. A customer who paid by card may have no
  wallet, so decide how you would refund them before you sell.
- **USDC is not money in your bank.** To turn it into your currency you use an exchange, and the exchange will ask
  *you* for ID.

## Turn it on

On the [request page](/request), tick "Also accept cards". Or write it in the link, with a Polygon address:

```
%SITE_URL%/pay#to=polygon:0xYourAddress&amount=49.00&name=Your%20Shop&card=seller
```

`card=seller` means you cover the service fee. `card=customer` adds it to the total. A higher total at the last step
makes some people give up, so if you choose it, say so before the checkout.

## When cards here are the wrong choice

- You sell a subscription. Every payment needs the customer to approve it.
- You sell for a few dollars. The minimum in many countries is higher than your price.
- Your customers expect to buy in one tap. An ID check on a first payment is slower than a normal card form.
