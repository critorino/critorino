# Changelog

Versions follow [semantic versioning](https://semver.org). Until 1.0, a minor version may change how something
works. Payment links already sent keep working.

## 0.1.3

- The site has pages with real amounts for common swaps, and one that lists everything Critorino does.
- Paying with another coin works up to $5,000 a payment. It was $1,000.
- The option says which coins it means, instead of "any coin".
- Paying with another coin costs the customer less, mostly on large payments: prices are compared each time.
- On payments under $50 the checkout says that converting costs more, and offers the direct ways to pay first.
- The request form suggests adding an Ethereum address when there is none, so more customers can pay without a conversion.
- In WooCommerce, a shop that takes cards says "Card or crypto" at its checkout and mentions that the card provider may ask
  for ID. Before, the option only said "Crypto".
- In WooCommerce, an order too small for a card is paid in crypto instead of being refused, and a busy address only leaves
  its own coin out.
- Buy and Swap show their form at once. It used to appear after the coins had loaded, and moved the page.
- Making a shop or asking for help is much quicker on a phone. The puzzle in place of a sign-up took about 28 seconds on a slow
  one, and now takes about 3.
- Pages follow the text size chosen in the browser, up to double, and fit screens of 320 pixels. The keyboard never leaves a
  control hidden behind a floating bar.
- On Cloudflare, a visitor who left while a page was loading could hold up the ones after them. Fixed.
- In the console and the apps, every screen starts at its top. They used to keep the place of the screen before.
- The Android app fits when the phone's letters are set to the largest size.
- When Android closes the app's pages to free memory, the app stays open, keeps waiting for payments and draws itself again.
- The Android and Windows apps announce a payment that arrived while they were not looking, as long as the request had been
  watched before. A payment made in parts is announced once per part.
- The card provider's own fee is described as 3.5-7%, which is what we measured. The pages said 2-5%.
- Five new guides: getting paid without KYC, being turned down as high risk, swapping without KYC, moving USDT between networks, and
  the ID checks when buying with a card.
- On a small phone, picking a coin at the checkout brings its networks into view.
- A reply in an open support ticket can be as short as "Yes".
- The console on your computer refuses a website that points its own name at it. Open it as `http://localhost:3001`, as always.
- Newer versions of the packages that sign transactions.
- A starter store in Next.js, in `examples/nextjs-store`.
- The guides read the same on GitHub as on the site. One said there that the payments API was still in development; it is open.

## 0.1.2

- The console and the apps have the forms of the public site. Buy crypto and Swap are two screens, with every coin
  the service offers instead of a short list, and the address of your own wallet already filled in.
- Requests in the console show what the customer will see while you write, and can last 30 days or until a date.
- "Move funds" is now "Send". You choose the coin together with its network, and an amount or all of it. It says
  which coin pays the network fee.
- Every list to choose from has the same design, with the coins' drawings, on all pages.
- Sending more than you have says how much there is.
- Locking the console while it reads the history no longer ends in an error.
- When a public network service is slow, the next one is asked at once, so payments are seen sooner.

## 0.1.1

- Card payments count as complete when the card provider took its own fee out of them, instead of showing as underpaid.
- In a list of payouts, a lost answer no longer makes the next person look doubtful too.
- The email is asked for on card payments only when the provider needs it from us.
- The Windows and Linux programs no longer carry the folder names of the computer that built them.

## 0.1.0

First public version.

- Payment links that carry the whole order, for Bitcoin, Ethereum, Base, Arbitrum, Polygon, BNB Smart Chain, TRON
  and Solana, in BTC, ETH, BNB, SOL, USDC and USDT, and for Monero, seen by the seller alone.
- Checkout with QR codes, browser wallets, receipts, card payments and payment with other coins. English and Spanish.
- Request page: a link, QR code, PDF or email from an address and an amount.
- Console: watch wallets from public keys, list and export up to 10,000 addresses per network, track requests, send, collect,
  refund, buy and swap.
- Links that open at critorino.com, at your own address, or at a temporary one opened from Settings.
- Payouts: pay a list of people with one approval, now or every week or month.
- A spending key can be saved on your own phone or computer, with a fingerprint or a password and a daily limit.
- WooCommerce plugin, for shops that use the payments API.
- For the payments API: a shop page to sell products, subscriptions and credits without code, a page for each product, a script
  that closes part of any web page until it is paid, and the seller's own name, logo and color on the checkout.
- Payouts on a later day: a list of people is signed in the console for one day or for the next months, and the service sends
  each payment on its day. USDC on Base, Arbitrum and Polygon, with a license.
- Server in Rust and the same contract on Cloudflare Pages.
- One-file programs for Windows and Linux, which say when a new version is out.
- Android app with signing in Rust, which says when a new version is out.
