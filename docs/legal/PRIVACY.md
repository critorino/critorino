# Privacy policy

What we know about you, why, for how long, and how to have it deleted. We keep as little as the service needs. There are no
accounts, no cookies and no ads. We count visits without knowing who came. This policy is in force from %UPDATED%.

## 1. Who is responsible

%IDENTITY%

That person or company decides how your data is used. There is one exception: the data of a shop's customers belongs to the shop,
and we handle it for the shop under the [data processing terms](/data-processing).

## 2. What we keep

| When you | We keep | Why | For how long |
|---|---|---|---|
| Open or pay a payment link | Nothing. The order is in the part of the address after `#`, which browsers do not send | We do not need it | We never have it |
| Make a short link | The order inside it: names, addresses, amounts, items and note | To open the link | Until its deadline, or 24 hours if it has none |
| Pay with a card | The amounts, the status, a one-time address and the transaction. If the card provider needs your email, it goes to them and we do not keep it | To follow the payment | 7 days |
| Pay with another coin | The coin, the amounts, the status and the transaction | To follow the conversion | 7 days |
| Buy crypto or swap | The coin, the amounts, the status, the deposit address of a swap and the transaction | To follow it and to help you if it fails | 14 days |
| Open a support ticket | The topic, the reference, your messages and, if you write it, your email | To answer you | 90 days after the last message |
| Write us an email | Your address and what you send | To answer you | While we need it for your matter. You can ask us to delete it sooner |
| Use the API, a shop or the bot | What sections 4 and 5 say | To give you the service | What sections 4 and 5 say |
| Visit a page of this site | One more in the count of that page for the day, and of the site you came from. No IP address, no identifier and nothing about your device. Payment and product pages are not counted | To know which pages are useful | 400 days, only as totals |
| Visit any page | A connection log: IP address, time, page and result | To keep the service safe and find faults | Up to 7 days on servers of our own. Our hosting provider keeps its own log under its policy |

If a purchase or a swap fails, the reference that the exchange service gave it stays until support has closed the case.

When you start a purchase or a swap, we pass your IP address, browser, language, time zone and system to the exchange service, which
asks for them to check each order. We do not write them down.

**Why we may do this.** To give you what you asked for: payments, the API, shops, tickets and the bot. For our legitimate interest in
keeping the service safe: the connection logs and the limits on requests. With your consent for what is optional, such as the email
on a ticket, which you can take back at any time. And because the law obliges us, when an authority with that power asks. By giving
us data in any of these ways you authorise us to use it for what this policy says.

## 3. What stays on your device

These things are saved by your browser and are not sent to us:

- **The request page** saves your name and addresses only if you tick "Remember on this device", with a list of the links you made
  there and their deadlines, so that it can warn you before you use an address again. "Forget" deletes both.
- **The payment page** remembers what you did with a link, such as the coin, the amount, the payment you started and whether it was
  paid, so that it does not ask you to pay twice. It keeps the last 20 links, for up to 30 days. If you prove a payment in Monero, it
  also keeps the two codes of that payment until the network confirms it.
- **Buy and Swap** remember the one that is open, until it ends.
- **Your shop** stays open until you close the tab. It saves its password for another day only if you ask to stay signed in, encrypted with a key that this browser can use but nobody can copy out of it. Signing out erases both.
- **What you bought** in a shop is known by a pass, and **your tickets** by a private link. The browser keeps both, and you can copy
  them.
- **The console and the apps** keep your wallets' public keys, your requests and, only if you choose it, a key that can spend. The
  wallets and the keys are encrypted.

Deleting the site's data in your browser deletes all of this.

## 4. The payments API and shops

- **For your key:** a scrambled copy of it, the name you give it, your notification addresses, and the receiving addresses or master
  public keys that you upload. A master public key shows every address that it can make, and so the history of that wallet.
- **For each payment:** its reference, amount, coins, addresses, status, what was seen on the blockchain, and the description and
  metadata that you add.
- **For each swap or purchase that your key starts:** its number, status, coins, amounts, deposit address and your reference. Not the
  addresses that your user gave. What you tell us about their connection goes to the exchange service and is not kept.
- **For a shop:** its products, name, colour and logo, the currency of your reports, your own web address and the payouts that you
  signed. For each customer: what they bought, until when, how many credits are left and the id that you gave them.
- **For a sale to a visitor:** a scrambled form of their network address that changes every day, so that one person cannot take every
  address of a shop. Nobody asks buyers for their name or email.
- **For how long:** payments, swaps, purchases and their events are deleted 30 days after we stop watching them, or 365 days while you
  have a license and for 30 days after it ends. Open payments stay while they are watched. A shop's products and customers stay until
  you delete it, because they are what people paid for.
- **For 24 hours:** the answers to your last requests, so that a repeated one is not done twice.
- **To delete everything at once:** "Delete the shop" in your shop, or `DELETE /api/v1/merchant`.

Keep personal details out of the reference, which is stored as you write it so that you can search for it.

## 5. The Telegram bot

- **What it keeps:** your chat's number, your language and settings, the wallet addresses you save, your requests, the products you sell and
  who bought them, the purchases you want to be reminded of, and your tickets.
- **For how long:** finished requests, 30 days. Swaps and purchases are followed for up to 4 days. Tickets, 90 days after the last
  message. A chat that nobody has used for a year is deleted whole, unless its customers still have time left.
- **In our group:** a scrambled form of a new member's number, for 2 days, to stop scam links.
- **To delete everything at once:** "Delete my data" in the bot's settings.

Telegram sees and keeps these chats under its own privacy policy, and they are not end-to-end encrypted.

## 6. Who else receives data

| Who | What | When |
|---|---|---|
| A licensed card provider | The amount, your email if it needs it from us, and from your connection the country, the language and the type of browser. On its page it asks you for card and identity data, which we never see | You pay or buy with a card |
| An exchange service | The coins, the amounts, the address that receives them and the one for a refund. Also your IP address, browser, language, time zone and system; from the bot, only the language | You buy, swap or pay with another coin |
| Public blockchain services | Your IP address and the address that is being read | A page checks a payment |
| Public price services | Your IP address | Our own prices are not available |
| The site that hosts a product's picture | Your IP address | The seller added a picture |
| Our hosting provider, today Cloudflare | Everything that passes through our servers | Always |
| Our email provider, today Zoho | The emails you send us and our answers | You write to one of our addresses |
| Telegram | The messages of the bot and the notices | You use the bot or link a chat |
| Courts and authorities | What they ask for, if we have it | The law obliges us |

The public services that a page asks are listed in the source code, in `packages/core/src/networks.ts`. Our own servers also ask
Tenderly and Nodies, which see the address that is being read but not who you are. We do not sell your data, give it to
advertisers or train artificial intelligence with it.

## 7. Public blockchains

What is written on a blockchain is public and stays there for good. Neither we nor anybody else can change it or delete it. Whoever
knows that an address is yours can see what it receives and sends.

## 8. The Windows, Linux and Android apps

Once a day, while it is open, an app downloaded from this site asks it for the newest version (`/downloads.json`). The site sees the
IP address of the device, and nothing about you, your wallets or your payments. A switch on the first screen turns this off. An app
from a store does not ask.

If you run your own copy of the software, what it keeps is yours and we do not see it. It uses our services only for cards, purchases
and swaps.

## 9. How we protect it

- Everything travels over HTTPS.
- Emails, messages, master public keys, notification secrets, descriptions, what a product delivers, who a payout pays, and your
  customers' ids are stored encrypted. The service holds the key. This protects a stolen copy of the database, not against the service
  itself.
- API keys, passes and tickets are stored scrambled, so that nobody can read them back from the database.
- Only the person responsible enters the administration panel. It asks for a password and other checks, and writes down who did what.
- Copies for emergencies can keep something that you deleted for up to 30 more days.
- If a security breach puts you at risk, we tell the authority and you within the time that the law sets, on this site and by every
  way we have of reaching you.

## 10. Other countries

Our hosting and email providers, Telegram, the card provider and the exchange service work in several countries, the United States among them, and
your data can be handled there. Where the law asks for it, we use the standard contract clauses of the European Commission or another
guarantee that the law accepts. By using those services you authorise this.

## 11. Your rights

You can ask us what we have about you, get a copy that you can use elsewhere, correct it, delete it, limit or refuse a use of it, and
take back a consent. You can also ask for proof of what you authorised. It is free.

- **How.** Most of it you can do yourself, with the buttons named above. For the rest, open a [ticket](/support#topic=other). Tell us
  the key, the ticket or the chat that the data belongs to: we do not know your name, so there is no other way to find it.
- **When.** We answer a question within 10 business days, and a correction or deletion within 15. If we need longer we tell you why and
  give you a date, never more than 5 business days later.
- **If you do not agree with our answer**, you can complain to the data protection authority of your country. %DATA_AUTHORITY%

## 12. Automatic decisions

We make no automatic decision that affects your rights, and we do not build profiles. The card provider and the exchange service can
decide automatically when they check a transaction. Ask them to have a person look at it.

## 13. Minors

The service is not for people under 18, and we do not knowingly keep their data. If you think that we have some,
[tell us](/support#topic=other) and we delete it.

## 14. Changes

We publish each new version here with its date. If it changes what we keep or who receives it, we say so on this site before it
applies. We keep data only for the times written here.

On December 30, 2026 we added the emails that people send us, and the provider that stores them.

People in California: we do not sell or share personal information, and there is no tracking for a "Do Not Track" signal to stop.
