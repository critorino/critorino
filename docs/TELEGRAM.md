# A Telegram bot to get paid, swap and buy crypto

Ask for a crypto payment inside any Telegram chat, change one coin for another, or buy crypto with a card. You
don't open an account. What you are paid goes straight to your own wallet; the bot never holds it.

| In the bot | Will you be asked for ID? |
|---|---|
| Get paid in crypto | No |
| Get paid by card | Not you. The card provider may ask your customer |
| Swap one coin for another | Usually not. If a swap is flagged in its review, you may be asked |
| Buy crypto with a card | The card provider may ask you, so don't count on buying without KYC |

The official bot and community group are linked from the [support page](/support). Any other account
using our name is not us.

## Ask for a payment

1. Open the bot and send an amount: `25` for dollars, or `40 USDC` for a coin.
2. The first time, paste the address of your own wallet. Bitcoin, Ethereum and similar (`0x...`), TRON
   and Solana addresses work, and you can save several.
3. You get a message with the amount, an order number, a QR code and one button per coin. Forward it,
   or tap Share to drop it into any chat.

You don't have to leave a conversation. In any chat, type the bot's name and an amount, `@name 25`, and tap the request that
appears above the keyboard: it goes into that chat, even where the bot is not a member. In a group where it is, `/charge 25` does the same. Either way the
money goes to the wallet of whoever asked.

A request stays open for three hours. One wallet address holds one open request at a time, because two
payments to the same address could not be told apart. Add more wallets to have more requests open.

## Sell a subscription, credits or a file

Tap **My products**, then **New product**. The bot asks for its name, its price, how it is paid (once, by the
month, by the year or as a pack of credits), and what to hand over: a link, a code or any text. You get a page
to share. The page takes the payment and hands over what you wrote.

- The bot writes to you about each sale, and lists your customers with their dates or credits left.
- **Has this person paid?** Paste the pass they show you, and the bot answers.
- Each payment buys its months, and nothing is charged by itself. Your first 10 customers with a subscription or credits are free;
  a license lifts that number.

**If you bought something**, the page of your purchase has a button to be reminded on Telegram. The bot then
tells you when a payment arrives, and three days before your time ends, with a button to pay for more.

## What the bot tells you

It writes to you when money is arriving and when it is confirmed, and also when a payment came short,
over, late or not at all. It checks about once a minute. **My requests** also sends you a month of them as
a spreadsheet file.

## Buy crypto, swap and take cards

The exchange service decides which countries and people it accepts, and can hold an order while it checks.

- **Swap coins.** You see the estimate with every fee already taken out, and a button that lists them.
  You give the address that receives the coins and one for a refund, and get a deposit address. Most
  swaps need no ID; one that the checks flag may be asked for it.
- **Buy crypto with a card.** You see the estimate and its fees first, and finish on the card provider's page, which
  may ask for a photo ID or passport, a selfie, proof of address, or a national ID or tax number.
- **Accept cards.** Off until you turn it on, with the button under a request or in Settings. You receive USDC on Polygon, minus one service
  fee of 5 to 10%. The card provider may ask your customer for ID, never you.

Paying and being paid in crypto costs nothing beyond the network's own fee.

## Alerts for payments made through the API

`POST /api/v1/telegram` with your API key returns a link that works once, for ten minutes. Open it in
the Telegram account that should hear about that key's payments. It adds alerts only: it cannot change
the key, and requests made in the chat still pay into the chat's own wallets.

An AI agent that has your key can ask you to pay for something. The bot shows the reason, the amount and who
gets the money, and you decide. It cannot pay for you.

## What it stores

Telegram chats with bots are not end-to-end encrypted, so Telegram and the bot both see what is
written there: addresses, amounts and order numbers. The bot stores the chat's number, its settings, the
wallets you save, your requests, your products with their customers, and what you asked to be reminded about.
The chat's number, unfinished steps and what a product hands over are encrypted. Finished
requests are deleted after 30 days, and a chat nobody uses for a year is deleted whole, unless its customers
still have time left. Settings has a button that deletes everything at once. The
[request page](/request) stores nothing, if you prefer that.

## Stay safe

- We never ask for your recovery phrase or a private key, in any chat. The bot deletes a message that
  looks like one and tells you to move your money.
- Our team never writes to you first.
- Before you send or buy, check that the address shown is yours.
