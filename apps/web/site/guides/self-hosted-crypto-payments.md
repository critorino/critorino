# Self-hosted crypto payments: five programs compared

All five are free, open source and leave the money in your own wallet. Pick BTCPay Server for Bitcoin and Lightning,
SHKeeper or Bitcart for many coins on a server that watches them for you, and Critorino when you want payment links in
several networks with almost nothing to maintain. We make Critorino, so check the table against each project's own pages, linked below.

## Side by side

| | BTCPay Server | Bitcart | SHKeeper | DV.net | Critorino |
|---|---|---|---|---|---|
| Strongest at | Bitcoin and Lightning | The longest list of coins | USDT and USDC on many networks | Working with exchange accounts | Payment links with no node, database or keys on the server |
| USDT | With a plugin: TRON, Ethereum, Polygon | Yes, adding the token's contract | Yes, on eight networks | Its pages don't say | TRON, Ethereum, BNB Smart Chain, Solana |
| Monero | Community plugin | Yes | Yes | Planned | Yes. Your console sees the payments; you spend from a Monero wallet |
| Server it asks for | 2 cores, 4 GB of memory, 50 GB, for Bitcoin alone | 1 GB of memory, 10 GB of disk | 2 cores, 6 GB of memory, 20 GB | 4 cores, 4 GB of memory, 30 GB | Any. The program uses about 10 MB of memory |
| Store plugins | WooCommerce, Shopify | WooCommerce | WooCommerce, WHMCS, OpenCart, PrestaShop | Code libraries | <!--api-->WooCommerce, through our payments API<!--/api--><!--noapi-->None yet: a link goes in the store's manual payment method<!--/noapi--> |
| Tells your server when paid | Yes | Yes | Yes | Yes | Not from your own copy<!--api-->. The [payments API](/api) does<!--/api--> |
| Licence | MIT | MIT | GPL-3.0 | MIT | MIT |

## Choose by what you need

- **Bitcoin and Lightning:** BTCPay Server. Bitcoin is its developers' only focus, and it documents everything.
- **Your shop must mark orders as paid by itself:** BTCPay Server, Bitcart or SHKeeper, with their store plugins<!--api-->, or our
  [WooCommerce plugin](/integrations) if you don't mind that it uses our service<!--/api-->.
- **Monero:** Bitcart or SHKeeper if your shop must know by itself. Critorino if seeing each payment in your own console is enough: it needs no Monero node.
- **Invoices, a pay button, a sale in a chat:** Critorino. A link needs no server at all, and hosting your own copy is
  one small program.
- **Customers who want to pay by card:** Critorino, on the same link, for one service fee. The card provider may ask the customer for ID.

## What we don't have

- **Lightning.**
- **A store plugin that works with your own copy.**<!--api--> Ours uses the payments API.<!--/api-->
- **Years of use.** It is a new project, and no outside firm has audited it. The code is public, and the server never
  holds a key, so a break-in there cannot move your money.

## What to check in any of them

- **Where the keys are.** A program that only receives needs your public key or addresses. If it asks for your recovery
  phrase to accept payments, know why before you type it.
- **What the public key reveals.** Anyone who has it sees every payment you received with it. Protect the server that
  stores it.
- **Who updates it.** Look at the date of the last change in its repository.
- **What happens to a wrong payment.** Too little, too late, or on another network: read how each one handles it.

[How to run your own copy of Critorino](/open-source).

## Sources

Read on 22 December 2026, each project's own pages: BTCPay Server's
[server sizes](https://docs.btcpayserver.org/Docker/specs/), [coins](https://docs.btcpayserver.org/FAQ/Altcoin/) and
[plugins](https://plugin-builder.btcpayserver.org/public/plugins); Bitcart's
[coins](https://bitcart.ai/coins) and [requirements](https://docs.bitcart.ai/deployment);
[SHKeeper](https://shkeeper.io/) and its [requirements](https://shkeeper.io/kb/requirements/server-requirements-for-integration);
and [DV.net's repositories](https://github.com/dv-net).
