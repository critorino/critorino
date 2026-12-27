# Add crypto payments to your store

From a link you paste into a chat to checkout inside your own code. Pick the level that fits; you
can move up later without changing anything you already sent. None of it needs an account, and
the money always goes straight to your own wallet.

## Choose your level

| Level | Effort | You get |
|---|---|---|
| 1. A link | No code, 2 minutes | A checkout page for one payment, sent by chat, email or QR code |
| 2. A button or embedded checkout | Paste HTML, 5-10 minutes | A pay button on your site, or the checkout inside your page |
| 3. Checkout, then back to your site | One extra field | The customer returns to your thank-you page after paying |
| 4. Your store platform | 15-30 minutes | Shopify and others with their own manual payment method<!--api-->, and a plugin for WooCommerce<!--/api--><!--noapi-->, WooCommerce too<!--/noapi--> |
| 5. Your own code | A few lines, no key | Links built per order on your server, payment confirmed from the blockchain |
| 6. Hosted API and webhooks | A key, no account | Crypto and card payments with a callback, card purchases and swaps |
| 7. Your AI assistant or agent | One sentence | Any of the above, written for you |

Every level makes the same link. The full field list is on the [developer page](/developers).

## 1. A link

```
https://<checkout host>/pay#to=base:0xYourAddress&amount=25.00&name=Your%20Shop&title=Logo%20design
```

Or fill in the [request page](/request), which also makes a QR code and a PDF invoice. Add
`expires=2030-01-31T18:00:00Z` (or epoch milliseconds) if the price should not stay open forever,
and `ref=INV-1042` to match it to your records.

## 2. A button or embedded checkout

After you create a link on the request page, its Share menu copies either a **pay button** (a plain
link with inline styles) or an **embed code** (the checkout in a frame on your page). Both snippets,
ready to edit, are on the [developer page](/developers#ways-to-add-it-to-your-site). Neither loads a
script, sets a cookie or tracks visitors.

One link per product works well for fixed prices: a donation button, an ebook, a consultation slot.
<!--api-->
To keep part of a page closed until somebody pays, create a product in [your shop](/shop) and paste two lines:

```html
<div data-locked hidden>Only people who paid see this.</div>
<script src="https://<checkout host>/unlock.js" data-product="prd_..." defer></script>
```

`<div data-delivers></div>` shows the product's own text, which is not in the page before paying. In your own script,
`Critorino.spend(1)` uses up a credit and the `critorino` event tells you when something changed. The source code
has a complete page, `examples/locked-page.html`, and an app with a server, `examples/credits-app.ts`.
<!--/api-->
## 3. Checkout, then back to your site

Add `return` with the page the customer should land on afterwards. Put your own order number in it,
so your page knows which order it is:

```
https://<checkout host>/pay#to=base:0xYourAddress&amount=49.00&name=Your%20Shop&ref=ORDER-1042&return=https%3A%2F%2Fyourshop.example%2Fthanks%3Forder%3DORDER-1042
```

When the payment is confirmed, the checkout shows "Payment received" with a button back to your
page. If your page is on the same site as the checkout, it returns there by itself after a few
seconds. Inside an embedded checkout, the button opens your page in the full window.

**A visit to your thank-you page does not prove payment.** Anyone can open that URL. Before you ship,
confirm that your address received the amount (see "Knowing that you were paid" on the developer
page), or check the request in the console's Activity view.

## 4. Store platforms

The pattern is the same everywhere: add the store's own **manual payment method** named "Crypto",
then show the customer a Critorino link built from the order total and order number. You mark the
order paid once the payment is on chain. These setups need no plugin and no app approval.

### Shopify

1. **Settings, Payments, Manual payment methods, Create custom payment method.** Name it
   `Crypto (Critorino)`. In "Additional details" write: "You'll get a payment link on the next page
   and by email. Pay within 24 hours."
2. **Settings, Notifications, Customer notifications, Order confirmation, Edit code.** Add this where the link should appear:

```liquid
{% for transaction in transactions %}
  {% assign method = transaction.gateway_display_name | downcase %}
  {% if method contains "critorino" %}
    {% assign total = total_price | divided_by: 100.0 | round: 2 %}
    {% assign ref = order_name | remove: "#" | prepend: "SHOP-" %}
    {% assign deadline = created_at | date: "%s" | plus: 86400 | times: 1000 %}
    <p><a href="https://<checkout host>/pay#to=base:0xYourAddress&amount={{ total }}&name={{ shop.name | url_encode }}&ref={{ ref }}&expires={{ deadline }}&return={{ order_status_url | url_encode }}">Pay {{ total_price | money }} with crypto</a></p>
  {% endif %}
{% endfor %}
```

3. Place a test order with that method and check the link. Shopify's exact method name can differ by
   language, which is why the snippet matches on "critorino" in lower case; print
   `{{ transaction.gateway_display_name }}` once if the link does not show.
4. When the payment arrives (in your wallet or the console, matched by the `SHOP-1001` reference),
   open the order and **Mark as paid**.

The link carries a dollar amount, so use this in a store that sells only in dollars: `total_price` comes in the currency
each customer chose. If your store sells in another currency, add the converted dollar
amount yourself or price the link in a coin with `currency=USDC`, and show your own currency with
`local=` (for example `local=45.00 EUR`), which the checkout displays next to the dollar price.

### WooCommerce

<!--api-->**With the plugin.** Orders change to "processing" by themselves when the payment is confirmed.

1. Download `critorino-woocommerce-<version>.zip` from the releases of the public repository, and add it in **Plugins, Add
   plugin, Upload**.
2. In **WooCommerce, Settings, Payments, Critorino**, turn it on and paste your wallet's extended public key or your
   receiving addresses. It never asks for a recovery phrase.
3. If your prices are not in dollars, write how much a dollar is worth in your currency. Save. A key is made for you.
4. Buy something cheap from your own shop to try it.

The customer picks the coin on the payment page. A payment that is short or late puts the order on hold with a note, and
you decide. The plugin sends the service the order's number and total, never who your customer is.

**Without the plugin**, and without the service:

<!--/api-->1. **WooCommerce, Settings, Payments, Check payments.** Enable it, rename the title to `Crypto`, and
   set the description to "You'll get a payment link on the next page."
2. Add this to your theme's `functions.php` or a code-snippets plugin. It prints a pay button on the
   order-received page for that method:

```php
add_action('woocommerce_thankyou_cheque', function ($order_id) {
    $order = wc_get_order($order_id);
    $link = 'https://<checkout host>/pay#' . http_build_query([
        'to' => 'base:0xYourAddress',
        'amount' => number_format((float) $order->get_total(), 2, '.', ''),
        'name' => get_bloginfo('name'),
        'ref' => 'WC-' . $order->get_order_number(),
        'expires' => (string) ((time() + 86400) * 1000),
        'return' => $order->get_checkout_order_received_url(),
    ], '', '&', PHP_QUERY_RFC3986);
    echo '<p><a class="button" href="' . esc_url($link) . '">Pay with crypto</a></p>';
});
```

3. When the payment arrives, set the order to Processing.

### Everything else

Wix, Squarespace, Webflow, Carrd, Gumroad-style pages, Notion, link-in-bio pages and newsletters can
all hold a link or a button. Use one fixed-price link per product, or level 5 when the price changes
per order.

## 5. Your own code

Build the link on your server when the customer checks out, store the reference with the order, and
confirm on chain before you fulfil. No key, no SDK:

```ts
const link = new URL("https://<checkout host>/pay");
link.hash = new URLSearchParams({
  to: "base:0xYourAddress",
  amount: order.total.toFixed(2),
  name: "Your Shop",
  ref: `ORDER-${order.id}`,
  expires: String(Date.now() + 60 * 60 * 1000),
  return: `https://yourshop.example/orders/${order.id}`,
}).toString();
redirect(link.toString());
```

```python
import time
from urllib.parse import urlencode
link = "https://<checkout host>/pay#" + urlencode({
    "to": "base:0xYourAddress",
    "amount": f"{order.total:.2f}",
    "name": "Your Shop",
    "ref": f"ORDER-{order.id}",
    "expires": str(int((time.time() + 3600) * 1000)),
    "return": f"https://yourshop.example/orders/{order.id}",
})
```

To confirm, read your address's balance or transfers from any public endpoint (examples per
network on the developer page). Give each open order its own address, or price in USDC on Solana,
where each link carries its own reference, so two payments can never be confused.

## 6. Hosted API and webhooks

For apps that want a callback instead of checking the chain: create a payment with one call,
Critorino watches the addresses and sends a signed webhook when it is paid. The same key
takes cards and lets your users buy crypto by card or swap coins. A key needs no account, only a
short proof-of-work puzzle. See the [payments API](./HOSTED.md).

Starting from nothing? The [Next.js store](https://github.com/critorino/critorino/tree/main/examples/nextjs-store) has products,
order pages and a webhook that checks its signature, and needs no database.

It also sells products, subscriptions and packs of credits. An app without a server can use it with no key inside: the
product's id is public and can only sell that product at its price. The service remembers who paid, until when, and how
many credits they have left.<!--api--> [Your shop](/shop) does all of it with buttons, and gives you the text to paste
into an AI assistant.<!--/api-->

## 7. Your AI assistant or agent

Tell your coding assistant:

> Read https://<checkout host>/llms-full.txt. Add a "Pay with crypto" option to my checkout that
> sends the customer to a Critorino payment link for the order total, with my Base address
> 0xYourAddress, the order number as ref, and my thank-you page as return. Confirm payment on chain
> before marking the order paid.

An agent that sells something can make a link the same way and send it to the buyer. An agent that
pays and holds a different coin can use the conversion API described on the developer page.

## Examples

| Who | What they use | How |
|---|---|---|
| A freelancer | Level 1 | A link with `title`, a deadline a week out and a PDF invoice from the request page |
| A creator selling downloads | Levels 2 and 3 | A button per product with `return` to the download page, released after the payment is seen |
| A Shopify shop | Level 4 | The manual method and the confirmation-email link above |
| An app selling credits or a monthly plan | Level 6 | A product, a pass for each customer, and one question before each use: is it paid? |
| A nonprofit | Level 2 | A donation button with `amount` left to a few fixed choices, one link each |
| An agent selling API access | Level 7 | The agent creates the link for each buyer and checks the chain itself |

## If you fork the software

The checkout, request page and console are open source and run on your own server. Card payments
and other-coin conversions go through Critorino's card and conversion services by default, which is
how those features work without any setup. A fork that turns them off (`CRITORINO_CARD_API=off`,
`CRITORINO_SWAP_API=off`, `CRITORINO_RAMP_API=off`) or points them elsewhere needs its own provider accounts and keys.
Crypto payments need neither.
