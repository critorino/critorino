=== Critorino: Crypto and Card Payments for WooCommerce ===
Contributors: critorino
Tags: crypto, usdc, usdt, bitcoin, payment gateway
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 8.0
Stable tag: 0.1.3
License: MIT
License URI: https://opensource.org/licenses/MIT

Take crypto and card payments to your own wallet: USDC, USDT, Bitcoin and more. No account to open and no monthly fee.

== Description ==

Your customer picks a coin on the payment page and pays from their own wallet. The money goes straight to yours, and the
order changes to "processing" by itself when the payment is confirmed.

You can take cards too. The customer pays by card and you receive USDC at your own Polygon address.

* **No account and no paperwork for the shop.** Paste a public key or an address and save. A key for the service is made for you.
* **Nobody holds your crypto.** Direct payments go from the customer's wallet to yours.
* **Coins:** BTC, ETH, BNB, SOL, and USDC and USDT on the usual networks. Customers can also pay with Monero, Litecoin and
  others, and you receive USDT.
* **Any currency.** You set how much a dollar is worth in yours.
* **Test it first.** A setting switches to test networks, where coins have no value.
* Works with the block checkout, the classic checkout and high-performance order storage. In English and Spanish.

= What it costs =

* **Crypto, in a coin you accept:** no Critorino fee. Your customer pays their network's fee.
* **Crypto, in another coin:** nothing for you. The customer pays the conversion, inside the amount they see.
* **Cards, only if you turn them on:** 6% of each payment, paid by you or by the customer, as you choose. The card provider adds
  its own fee, usually 3.5% to 7%, or takes it out of what you receive. A card payment starts at 6 dollars.
* **The plugin:** free, with nothing locked.

All fees, with examples: [critorino.com/guides/fees-and-limits](https://critorino.com/guides/fees-and-limits).

= What it never asks for =

Your recovery phrase or a private key. If you paste one by mistake, the plugin refuses it before it is saved.

= Who may be asked for ID =

You are not asked. For a card payment, the licensed card provider may ask your customer for a photo ID, a selfie or proof of
address. If a conversion from another coin is flagged, that service may ask the customer too.

== External services ==

This plugin needs the Critorino payments API, at api.critorino.com, to watch the blockchain and tell your shop when a payment
arrives. It contacts nothing until you turn the payment method on and save.

* **When you save the settings with the method on:** your shop's name, the public keys or addresses you pasted, and the address
  of your shop where notices are sent.
* **When a customer places an order with this method:** the order's number, its total in dollars and the address of its "order
  received" page. Never the customer's name, email, address or products.
* **While an order waits to be paid:** the payment's number, to ask whether the money arrived.

The customer pays on a page at critorino.com. If they choose a card, that page takes them to a licensed card provider, which has
its own terms.

[Terms of service](https://critorino.com/terms), [privacy policy](https://critorino.com/privacy) and
[acceptable use](https://critorino.com/acceptable-use).

== Installation ==

1. Install and activate the plugin. WooCommerce must be active.
2. Open WooCommerce, Settings, Payments, Critorino.
3. Turn it on, and paste your wallet's extended public key (xpub, or zpub for Bitcoin) or your receiving addresses.
4. If your shop's currency is not the US dollar, write how much a dollar is worth.
5. To take cards, choose who pays the fee under Cards. You need a Polygon address, the same one as for Ethereum.
6. Save, then buy something cheap from your own shop to try it.

== Frequently Asked Questions ==

= Public key or addresses? =

A public key gives every order its own address, so any number of customers can pay at once. The service can then see that
account's payments. With addresses the service sees only those, and each one serves one customer at a time.

= How long until an order is marked as paid? =

Usually one or two minutes. Bitcoin waits for its first confirmation, which takes ten minutes or more. For a card, the provider
decides how long it checks the payment.

= What if somebody pays too little, too much or late? =

The order goes on hold with a note that says how much arrived, and you decide. If they paid too much, the order goes on
and the note says so.

= How do I refund? =

Send the money from your wallet to an address the customer gives you. Nobody can reverse a blockchain payment, and the
address it came from may belong to an exchange.

= Does it work with subscriptions? =

No. A crypto payment has to be sent by the customer each time.

= Is there anything I cannot sell? =

Yes. What you sell must be legal where you and your customer are. The full list is in the
[acceptable use](https://critorino.com/acceptable-use) page.

= Where is the code? =

At [github.com/critorino/critorino](https://github.com/critorino/critorino/tree/main/integrations/woocommerce). The plugin's
scripts are the ones you read there, with nothing compressed. The payment page and the self-hosted version are in the same place.

== Screenshots ==

1. The payment method in the block checkout.
2. The page where the customer pays.
3. The settings: public keys or addresses, coins and cards.
4. An order that changed by itself when the money arrived.

== Changelog ==

= 0.1.3 =
* When the shop takes cards, the payment method says so at checkout and mentions that the card provider may ask for ID. Your own name and description are kept if you wrote them.
* An order too small for a card is now paid in crypto. Before, a shop with cards on refused it.
* When one of your addresses is waiting for another order, the other coins are still offered. Before, the customer had to wait.
* The card setting links to the fees.
* A clearer readme: what is sent to outside services, and what each kind of payment costs.

= 0.1.2 =
* No changes in the plugin. Same number as the rest of Critorino.

= 0.1.1 =
* No changes in the plugin. It carries the version of the rest of Critorino.

= 0.1.0 =
* First version.
