# Charge a subscription or sell credits in your app, with no server

Create a product in [your shop](/shop), copy its text and paste it into the assistant that builds your app. Your app
sells it, and asks one question before each use: has this person paid? You need no server, no account and no secret
key.

## How it works

1. **Create the product.** Write its name and price, and choose how it is paid: once, by the month or in credits.
2. **Put it in your app.** Paste the text of the product into Lovable, Bolt, Replit, Cursor or Claude Code. You can also
   share its page as it is.
3. **The customer pays**, in crypto, or by card if you accept cards. They get a pass, which works like a ticket.
4. **Your app asks about the pass.** The answer says whether it is paid, until when, and how many credits are left.

The money goes straight to your own wallet.

## Which one to choose

| You sell | Choose | What your app does |
|---|---|---|
| An ebook, a template, a ticket | One payment | Shows the link or the code after paying |
| Access by the month | Subscription | Opens while the date has not passed |
| Images, messages, searches | Credits | Spends one before each use |

## Why there is no secret key in it

Security researchers scanned about 130,000 sites made with AI app builders, and 1 in every 5 exposed a secret, such as
a password or a key. Whoever finds one can use it as the owner would.

The id of a product is made to be public. It can only sell that product, at that price, to your own addresses. Somebody
who copies it can do one thing: buy from you.

## On an ordinary web page

These two lines close part of any page until the visitor pays:

```html
<div data-locked hidden>Only people who paid see this.</div>
<script src="%SITE_URL%/unlock.js" data-product="prd_..." defer></script>
```

Put the id of your product in place of `prd_...`. A button with the price appears where the closed part starts.

## Try it before you ask anybody for money

Open a practice shop. It works like a real one, on test networks. Start a purchase in your app, then press "Pretend it is
paid" in your shop: your app opens as it would for a customer.

## What it can't do

- **It never charges by itself.** Nobody can take crypto out of a wallet without its owner. Customers pay again to renew,
  and you are told three days before their time ends.
- **It can't hide what the browser already has.** A curious person can find it. Keep what is worth paying for on a
  server, or in the text of the product, which arrives only after paying.
- **It can't send refunds for you.** A refund is a payment you make. Then close that customer's access in your shop.
- **It can't skip the card provider's checks.** Somebody who pays by card may be asked for an ID. You never are.
  [What they will see](/guides/card-payments).

## What it costs

Products, their pages and crypto payments are free. Your first 10 customers with a subscription or credits are free too. For
more, a license covers all of them: you pay once for a number of months, and nothing renews. Cards carry a
[service fee](/guides/fees-and-limits).

## Sources

Read on 22 December 2026.

- [RedHunt Labs](https://redhuntlabs.com/blog/echoes-of-ai-exposure-thousands-of-secrets-leaking-through-vibe-coded-sites-wave-15-project-resonance/): secrets exposed by sites made with AI app builders.
