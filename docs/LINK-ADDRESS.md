# Where your payment links open

A payment link has two parts: the page that opens it, and the order after the `#`. The order names your
wallet address, the amount and the deadline. Browsers never send that part to a server, so any copy of
the checkout can open any link. You choose which copy your customers see.

In the console: **Settings, Where customers open your links**. The line under the choices always shows
the address new links will use.

| Choice | Customers see | You need | Links last |
|---|---|---|---|
| **critorino.com** | Our checkout with your name on the order | Nothing | Until their deadline |
| **My own address** | Your domain | A domain, and the checkout hosted on it | Until their deadline (short links: see below) |
| **A temporary tunnel** | A random `trycloudflare.com` address | `cloudflared` installed, your computer left on | Until you stop the server |

## What Automatic does

1. If the server has a public address (`CRITORINO_PUBLIC_URL`) or an open tunnel, links use it.
2. Otherwise, if you opened the console on a public https address, links use that address.
3. Otherwise, as on your own computer or phone, links open on **critorino.com**.

Test links are the exception. critorino.com takes real payments only, so on testnet links stay on your
own computer unless you set an address or a tunnel.

## Use critorino.com

Nothing to set up. Create a link and send it. critorino.com serves the page and is never sent the order,
because it is after the `#`. Payments still go straight to your wallet, and your console tracks them
the same way.

You are trusting critorino.com to serve the honest page, as with any site you do not run. If you want to
remove that trust, use your own address.

## Use your own domain

**Free, in about two minutes: one click on Cloudflare.**

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/YOUR-USERNAME/critorino)

1. Press the button and sign in to Cloudflare. It copies the code to your GitHub or GitLab and publishes the checkout.
2. You get an address such as `https://critorino-pay.your-name.workers.dev`. Your own domain is optional: add it in the
   Worker's **Settings, Domains & Routes**.
3. In the console, choose **My own address** and enter that address.

It holds the pages your customers need and `/request`. It has no console, no keys and no list of your orders.

**Free, by hand: Cloudflare Pages or any static host.**

1. Run `npm ci && npm run build:checkout`.
2. Publish `apps/web/dist` (see `docs/DEPLOYMENT.md` for each host).
3. Add your domain in the host's dashboard, for example `pay.your-store.com`.
4. In the console, choose **My own address** and enter `https://pay.your-store.com`.

**On your server, with short links.**

1. Run the server with a checkout-only port and your public address:

   ```bash
   CRITORINO_CHECKOUT_PORT=3002 CRITORINO_PUBLIC_URL=https://pay.your-store.com ./critorino-server
   ```

2. Point your HTTPS proxy for `pay.your-store.com` at port 3002, never at the console's port.
3. Leave the console on **Automatic**. Links become short, as in `https://pay.your-store.com/pay/CRT-7Q2M-K9PX`.

Short links are kept in the server's memory, so **restarting the server ends the ones already sent**,
unless you give it a folder to keep them in: add `CRITORINO_DATA=/var/lib/critorino`. The downloaded
program for Windows and Linux does this by itself. Full links never depend on the server.

## Use a temporary tunnel

For a market stall, a demo or a home computer with no domain.

1. Install `cloudflared` from Cloudflare's official releases.
2. Start the server with `CRITORINO_TUNNEL=on`.

The server opens a tunnel to a checkout-only port, prints the address and uses it for new links. The
console is never reachable through it. When the server stops, the tunnel closes and **its links stop
opening**, even unpaid ones. A new start gets a new address. So give every tunnel link a short deadline,
and use your own domain or critorino.com for invoices.

Cloudflare offers these tunnels for testing, without a guarantee that they stay up. It also carries the
page unencrypted through its own servers, as any relay does.

## What does not change

- Payments go to the addresses in the link, whichever page opens it.
- Cards, other coins, purchases and swaps work the same on all three. They go through our services, so
  they need no accounts of your own (`docs/OPEN-SOURCE.md`).
- Changing the setting affects new links only. Links you already sent keep the address they have.
