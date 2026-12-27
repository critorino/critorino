# Is Critorino safe?

A direct crypto payment goes from your customer's wallet to yours, so there is no balance with us to freeze or lose. The
risks that remain are a wrong address, a fake copy of this site and a lost recovery phrase. This page says how to check
each one, and what nobody has checked yet.

## Who touches the money

| How the customer pays | Who holds the money on the way |
|---|---|
| In the coin you asked for | Nobody. It goes from their wallet to yours |
| With another coin | A conversion service, for the minutes it takes |
| By card | A licensed card provider, until it sends USDC to your address |

We never have your recovery phrase or your private keys, so we can't move your money. We can't recover it either.

## Check it yourself in ten minutes

1. **Pay yourself first.** Make a [link](/request), pay it with a small amount and see it arrive in your wallet.
2. **Compare the address.** The one on the payment page must be the one in your wallet. Check the first and the last
   six characters.
3. **Read the link.** The part after `#` holds the order, with your address in plain letters.
4. **Read the code.** It is [public](https://github.com/critorino/critorino), under the MIT licence. An AI assistant can read
   it with you: ask where a payment could be sent to another address.
5. **Check what you download.** Each file's checksum is on the release page, and
   [the guide](https://github.com/critorino/critorino/blob/main/docs/RELEASES.md#check-a-download) says how to compare it.

## What we ask for, and what we never ask for

| | |
|---|---|
| To receive payments | Your wallet's address, or its public key. Neither can spend |
| Your name, email or ID | Never, from someone who sells |
| Your recovery phrase or private key | Never in a chat, an email or a form on this site. Only the console and the apps ask for it, on your own device, to open a wallet or send money |

Anyone who asks for your phrase and says they are from Critorino is lying. Our accounts are listed on the
[support page](/support), and they never write to you first.

## What nobody has checked yet

- **No outside company has audited the code.** It has automated tests, and anyone can read it.
- **It is new.** Critorino opened in December 2026, so there are few users and few reviews to read.
- **Our pages have to be trusted when you use them.** Somebody who broke into critorino.com could show another address at the
  checkout. Compare the address on orders that matter, or [run your own copy](/open-source).

## If something goes wrong

**Critorino closes.** What you were paid is in your wallet and stays there. Payment links would stop
opening on critorino.com, and [your own copy](/open-source) opens the same ones. Shops and orders made with the API would stop.

**You are paid the wrong amount.** The order says how much arrived. The money is already yours, so you decide.

**You send money to a wrong address.** Nobody can bring it back, and that includes us.

**You lose your recovery phrase.** Nobody can restore it. Write it on paper before your first payment.

**A card customer asks for a refund.** [You send it from your wallet](/guides/card-payments#after-you-are-paid).

## Sources

Our [security notes](https://github.com/critorino/critorino/blob/main/docs/SECURITY.md), the [terms](/terms) and the
[privacy policy](/privacy), read on 27 December 2026.
