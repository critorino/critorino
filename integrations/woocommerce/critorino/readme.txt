=== Critorino for WooCommerce ===
Contributors: critorino
Tags: crypto, bitcoin, usdc, usdt, payments
Requires at least: 6.5
Tested up to: 7.2
Requires PHP: 8.0
Stable tag: 0.1.2
License: MIT
License URI: https://opensource.org/licenses/MIT

Take Bitcoin, USDC, USDT and other coins straight to your own wallet. No account and no monthly fee.

== Description ==

Your customer chooses crypto at checkout, picks a coin on the payment page and pays from their own wallet. The money goes
straight to yours. The order changes to "processing" by itself when the payment is confirmed.

* **No account.** Paste a public key or an address and save. A key for the service is made for you.
* **No Critorino fee on direct crypto payments.** Your customer pays their network's fee.
* **Coins:** BTC, ETH, BNB, SOL, and USDC and USDT on the usual networks. Customers can also pay with Monero, Litecoin and
  others, and you receive USDT.
* **Cards, if you turn them on.** You receive USDC on Polygon. There is one service fee for each card payment, shown
  before the customer pays. The card provider may ask your customer for ID, never you.
* **Any currency.** You set how much a dollar is worth in yours.
* Works with the block checkout, the classic checkout and high-performance order storage. In English and Spanish.

= What it never asks for =

Your recovery phrase or a private key. If you paste one by mistake, the plugin refuses it before it is saved.

= What it sends, and where =

This plugin uses the Critorino payments API at api.critorino.com. It needs it to watch the blockchain and tell your shop
when a payment arrives.

* When you save the settings with the method turned on: your shop's name, the public keys or addresses you pasted, and the
  address of your shop where notices are sent.
* When a customer places an order with this method: the order's number, its total in dollars and the address of its
  "order received" page. Never the customer's name, email, address or products.

The customer pays on critorino.com. [Terms](https://critorino.com/terms) and [privacy](https://critorino.com/privacy).

== Installation ==

1. Install and activate the plugin. WooCommerce must be active.
2. Open WooCommerce, Settings, Payments, Critorino.
3. Turn it on, and paste your wallet's extended public key (xpub, or zpub for Bitcoin) or your receiving addresses.
4. If your shop's currency is not the US dollar, write how much a dollar is worth.
5. Save, then buy something cheap from your own shop to try it.

== Frequently Asked Questions ==

= Public key or addresses? =

A public key gives every order its own address, so any number of customers can pay at once. The service can then see that
account's payments. With addresses the service sees only those, and each one serves one customer at a time.

= How long until an order is marked as paid? =

Usually one or two minutes. Bitcoin waits for its first confirmation, which takes ten minutes or more.

= What if somebody pays too little, too much or late? =

The order goes on hold with a note that says how much arrived, and you decide. If they paid too much, the order goes on
and the note says so.

= How do I refund? =

Send the money from your wallet to an address the customer gives you. Nobody can reverse a blockchain payment, and the
address it came from may belong to an exchange.

= Does it work with subscriptions? =

No. A crypto payment has to be sent by the customer each time.

== Changelog ==

= 0.1.2 =
* No changes in the plugin. Same number as the rest of Critorino.

= 0.1.1 =
* No changes in the plugin. It carries the version of the rest of Critorino.

= 0.1.0 =
* First version.
