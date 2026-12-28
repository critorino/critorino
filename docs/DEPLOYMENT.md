# Deploy it

Two halves with opposite requirements:

| | Who reaches it | Exposure |
| --- | --- | --- |
| **Console** (`/`) | You, and nobody else | Private: loopback, VPN, SSH tunnel or an identity gate such as Cloudflare Access |
| **Checkout** (`/pay`) | Any customer, on any phone | Public, over HTTPS |

The console keeps its data in your browser, encrypted (`docs/web/console.md`), and signs transfers
only in your tab. It has no login of its own, so it must be unreachable or behind a gate. The
checkout holds no secret: a full link carries the order in the URL fragment, which never reaches a
server. A short link (`/pay/CRT-4KTQ-9WHM`) is stored on the server until it expires.

Three ways to run it, all from the same build:

| | Server | Short links | Cost |
| --- | --- | --- | --- |
| **A. VPS** | `critorino-server` (Rust) | In memory, or on disk with `CRITORINO_DATA` | Any small VPS |
| **B. Cloudflare** | A Worker or Pages Functions (TypeScript) | Workers KV, up to 1,000 new links a day | Free plan |
| **C. Any static host** (Vercel, Netlify, GitHub Pages) | None | Not available; full links only | Free |

A and B answer the same HTTP contract, checked by one test suite (`tests/conformance/`).

---

## Build

Node 24 and npm build the pages; Rust builds the VPS server.

```bash
npm ci
npm run build:web          # console and checkout into apps/web/dist
npm run build:checkout     # only the pages for customers, for static hosts
npm run build:site         # a public website around them (see below)
npm run build:server       # target/release/critorino-server
```

---

## Option A: one VPS

```bash
git clone https://github.com/critorino/critorino.git /opt/critorino
cd /opt/critorino
npm ci && npm run build:web
cargo build --release -p critorino-server
```

Repeat the build after every pull. The server reads the pages from `apps/web/dist` relative to its
working directory (`CRITORINO_WEB_DIST` overrides that).

`/etc/systemd/system/critorino.service`:

```ini
[Unit]
Description=critorino
After=network.target

[Service]
Type=simple
User=critorino
WorkingDirectory=/opt/critorino
Environment=CRITORINO_PUBLIC_URL=https://pay.your-store.com
Environment=CRITORINO_CHECKOUT_PORT=3002
Environment=CRITORINO_DATA=/var/lib/critorino
StateDirectory=critorino
ExecStart=/opt/critorino/target/release/critorino-server
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now critorino
```

The console port (3001) answers only this machine. The checkout port (3002) serves the pages for customers and
answers 404 to everything else, the console and link creation included. Publish **only** the checkout port:

```nginx
server {
    listen 443 ssl http2;
    server_name pay.your-store.com;
    ssl_certificate     /etc/letsencrypt/live/pay.your-store.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/pay.your-store.com/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3002;
        proxy_set_header Host $host;
    }
}
```

Reach the console over SSH:

```bash
ssh -L 3001:127.0.0.1:3001 you@your-vps
# then open http://localhost:3001
```

### Settings

A value the server does not understand, such as `testnett`, stops it at the start and is named. It never falls
back to another value, because a mistyped network would take real money for a test.

| Variable | Default | Meaning |
| --- | --- | --- |
| `CRITORINO_CHAIN_ENV` | `mainnet` | `testnet` for test networks |
| `PORT` | `3001` | Console port |
| `CRITORINO_BIND` | `127.0.0.1` | Console address. Anything else prints a warning. On `127.0.0.1`, a request with this port and a name such as `site.example:3001` gets 421, unless it is the name in `CRITORINO_PUBLIC_URL` |
| `CRITORINO_CHECKOUT_PORT` | off | Checkout-only port |
| `CRITORINO_CHECKOUT_BIND` | `0.0.0.0` | Checkout-only address |
| `CRITORINO_PUBLIC_URL` | none | The public checkout address. The console builds short links on it |
| `CRITORINO_CARD_API` | `https://card.critorino.com` | Critorino's card service (`docs/api/CARDS.md`): links with `card=` offer a Card option and the card payment runs through it. `off` removes the Card option. Static hosts with no server use the default. Also read by the Pages Functions |
| `CRITORINO_SWAP_API` | `https://swap.critorino.com` | Critorino's conversion service: on links with a TRON or Ethereum address, the checkout offers "Another coin" (`docs/api/LINKS.md`). `off` removes it. Static hosts with no server use the default. Also read by the Pages Functions |
| `CRITORINO_RAMP_API` | `https://ramp.critorino.com` | Critorino's card purchase service, behind the `/buy` page and the console's "Buy crypto". The pages ask it first and show nothing while it is switched off centrally. `off` removes it. Also read by the Pages Functions |
| `CRITORINO_CONSOLE` | `on` | `off` turns the console port into a checkout-only one |
| `CRITORINO_SITE` | `off` | `on` serves the public site build (`npm run build:site`, point `CRITORINO_WEB_DIST` at `apps/web/dist-site`): home, developer, terms and privacy pages, `llms.txt`, `robots.txt` and the sitemap, plus the checkout and request page. Needs `CRITORINO_CONSOLE=off` |
| `CRITORINO_BASE_PATH` | none | Serve under a prefix such as `/shop` |
| `CRITORINO_WEB_DIST` | `apps/web/dist` | Where the built pages are |
| `CRITORINO_PRICE_TTL_MS` | `60000` | How long a price reading is reused |
| `CRITORINO_DATA` | none | Folder where short links are kept, so they survive a restart. Without it they live in memory |
| `CRITORINO_UPDATES` | `https://critorino.com` in the downloaded programs, off elsewhere | The site the console asks once a day which version is the newest. `off` never asks |
| `CRITORINO_MAX_ORDERS` | `5000` | Short links kept before the oldest gives way |
| `CRITORINO_<NETWORK>_RPC` | built-in public endpoints | Comma-separated RPC URLs, e.g. `CRITORINO_BASE_RPC` |
| `CRITORINO_TUNNEL` | `off` | `on` opens a temporary public address with `cloudflared` |
| `CRITORINO_CONSOLE_SECRET` | none | Serve the console only to requests that carry it ([admin panel](./ADMIN-PANEL.md)). At least 24 characters |
| `CRITORINO_<NETWORK>_<ASSET>_TOKEN` | built-in contracts | Token contract override. A mis-checksummed EVM address stops the server from starting |

`/pay`, `/buy` and `/swap` can be embedded in other sites; every other page refuses it. The rule is written in three
places that must agree: `apps/server/src/http.rs`, `apps/web/public/_headers` and `vercel.json`.

---

## Option B: Cloudflare, free plan

### One click, for the checkout alone

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/critorino/critorino)

The button publishes this repository as a Worker with the pages for customers and `/api/config` and `/api/prices`. The console
stays on your own computer or phone, which is the safest place for it. Settings are in `wrangler.jsonc`, the code in
`apps/web/worker.ts`. The repository has to be public. In your fork, put your own user name in the button's address.

Then tell your console to use the new address: `docs/LINK-ADDRESS.md`.

`npm run build` makes the pages it publishes. Try it on your machine with that, then `npx wrangler dev --port 8797` and
`CONFORMANCE_WORKER_URL=http://127.0.0.1:8797 node --test tests/conformance/worker.test.ts`.

### Console and checkout, with Cloudflare Pages

Two Pages projects share one KV namespace, mirroring the VPS's two ports:

| Project | Built with | Who reaches it | Settings |
| --- | --- | --- | --- |
| `critorino-console` | `npm run build:web` | You, through Cloudflare Access | `CRITORINO_PUBLIC_URL`, `CRITORINO_ACCESS_TEAM`, `CRITORINO_ACCESS_AUD`, `CRITORINO_CHAIN_ENV`, KV `ORDERS` |
| `critorino-pay` | `npm run build:checkout` | Customers | `CRITORINO_CHECKOUT_ONLY=1`, `CRITORINO_CHAIN_ENV`, KV `ORDERS`, optional `CRITORINO_CARD_API` |

The Functions in `apps/web/functions/` serve `/api/*` for both. Everything else is static.

### Steps

1. **Log in and create the storage** (once):

   ```bash
   cd apps/web
   npx wrangler login
   npx wrangler kv namespace create ORDERS
   ```

2. **Deploy both projects** from `apps/web`, so the `functions/` folder is included:

   ```bash
   npm run build:web --prefix ../..
   npx wrangler pages deploy dist --project-name critorino-console
   npm run build:checkout --prefix ../..
   npx wrangler pages deploy dist --project-name critorino-pay
   ```

   With Git integration instead: root directory `apps/web`, output directory `dist`, build command
   `npm run build` (console) or `npm run build -- --mode checkout` (checkout).

3. **Bind the KV namespace** as `ORDERS` in both projects (Settings, Bindings), and set the
   variables in the table above. `CRITORINO_PUBLIC_URL` on the console project is the checkout
   project's address, e.g. `https://critorino-pay.pages.dev`.

4. **Put the console behind Cloudflare Access** (Zero Trust, free for up to 50 users):
   - Add a self-hosted application for `critorino-console.pages.dev` **and** `*.critorino-console.pages.dev`,
     so preview deployments are covered too.
   - Policy: allow your email only.
   - Copy the application's audience tag into `CRITORINO_ACCESS_AUD`, and your team name, the part
     before `.cloudflareaccess.com`, into `CRITORINO_ACCESS_TEAM`.

   Creating links checks the Access login itself, so a missing or wrong policy fails closed: link
   creation answers 403 and the console falls back to full links.

5. In the console's **Settings**, leave the checkout address empty. Links are built on
   `CRITORINO_PUBLIC_URL`.

### Free-plan limits that apply

- 100,000 Function requests a day across the account. Static files are free and unlimited.
- 10 ms of CPU per request. These Functions mostly wait on fetches, which do not count.
- **1,000 KV writes a day: at most 1,000 new short links a day.** Past that, link creation fails
  until 00:00 UTC and the console uses full links.
- Price caching uses Cloudflare's cache, which applies on a custom domain. On `*.pages.dev`, each
  `/api/prices` call may reach the price services. They often refuse servers that share their address with many
  others, as these do: then the customer's browser asks them itself.

### Testing it locally

`wrangler pages dev` runs Cloudflare's runtime on your machine:

```bash
cd apps/web
npx wrangler pages dev dist --port 8788 --kv ORDERS --persist-to ../../.wrangler-state \
  --binding CRITORINO_CHAIN_ENV=testnet --binding CRITORINO_ALLOW_UNPROTECTED=1 \
  --binding CRITORINO_PUBLIC_URL=http://127.0.0.1:8789
# in a second shell, with a checkout-only build in another folder:
npx wrangler pages dev ../../dist-checkout --port 8789 --kv ORDERS --persist-to ../../.wrangler-state \
  --binding CRITORINO_CHAIN_ENV=testnet --binding CRITORINO_CHECKOUT_ONLY=1

CONFORMANCE_URL=http://127.0.0.1:8788 CONFORMANCE_CHECKOUT_URL=http://127.0.0.1:8789 \
  node --test tests/conformance/http.test.ts
```

`CRITORINO_ALLOW_UNPROTECTED=1` skips the Access check. It is for local testing only; never set it on
a deployed project.

To try the card option against a card service running on your machine, build with
`CRITORINO_DEV_CONNECT=http://127.0.0.1:<port>` so the page's security policy lets it connect (only a
localhost address is accepted), and bind `CRITORINO_CARD_API` to the same address. Production builds
leave `CRITORINO_DEV_CONNECT` unset.

---

## Option C: any static host

```bash
npm ci && npm run build:checkout
```

Upload `apps/web/dist`. `vercel.json`, `_headers` and `_redirects` set the security headers and
routes on Vercel, Netlify and Cloudflare Pages. With no server:

- Network settings come from `packages/core/src/networks.ts`, so endpoint changes need a rebuild.
- Prices come from CoinGecko, or DefiLlama when it does not answer, straight to the customer's browser.
- Short links do not resolve. Use full `/pay#...` links.

The console is not part of this build. Run it locally (Option A on your machine) or on Option B.

---

## The public site

`npm run build:site` builds a website around the checkout, like critorino.com: a home page, the guides in `docs/`,
terms and privacy, the request, buy and swap pages, and the files search engines and AI agents read
(`llms.txt`, `sitemap.xml`). It never includes the console. You need it only if you offer payment links to other
people.

| Setting (at build time) | Default | Purpose |
| --- | --- | --- |
| `CRITORINO_SITE_URL` | `https://critorino.com` | Canonical URLs, sitemap, Open Graph, the host shown in examples |
| `CRITORINO_REPO_URL` | none | Adds a "Source code" link, the repository in the structured data, and the download section |
| `CRITORINO_FDROID_URL` | none | The app's F-Droid page. Until set, Android shows as not published |
| `CRITORINO_OPERATOR` | none | Who runs the site, named in the terms and privacy pages. The build warns when unset |
| `CRITORINO_CONTACT` | the Telegram bot or group below, if set | Where questions and abuse reports go (an email or a page), in the same pages |
| `CRITORINO_BUY` | unset | `on` adds "Buy crypto" to the menu, sitemap and AI files. The `/buy` page is built either way |
| `CRITORINO_CARDS` | unset | `on` when card payments work, so that their guide is no longer marked "Not live yet" |
| `CRITORINO_API_URL` | `https://api.critorino.com` | The hosted API, used by `/support` and `/api` |
| `CRITORINO_API` | unset | `on` adds the `/api` and `/shop` pages, the page of each product (`/item`) and `unlock.js`, and links to them |
| `CRITORINO_DOMAINS`, `CRITORINO_PAYOUTS` | unset | `on` lists what a license adds when the API offers them: the shop's own web address, and payouts on a later day |
| `CRITORINO_SWAP` | unset | `on` adds Swap to the menu, home page, sitemap and AI files. The `/swap` page is built either way and shows nothing while the service has swaps off |
| `CRITORINO_TELEGRAM` | none | The official bot's username. Adds its guide, footer link and privacy section; without it nothing mentions Telegram |
| `CRITORINO_COMMUNITY` | none | The community group's `https://t.me/...` link |
| `CRITORINO_NEWS` | none | The news channel's `https://t.me/...` link. The footer links to its web page, which search engines can read |
| `CRITORINO_PROFILES` | none | Your other official profiles, full links separated by commas. Search engines read them in the page's structured data |

The terms and privacy pages describe what the software does; they are a starting point, not legal
advice. Have them reviewed for the country you operate from before relying on them, and update the
date in `vite.config.ts` (`LEGAL_UPDATED`) when you change them.

On Cloudflare, as one Worker, which also connects the domain if it is in your account:

```bash
npm run build:site
npx wrangler deploy --config apps/web/site.jsonc --domain your-domain.com
```

Files are free there, and only the pages that AI agents can ask for as Markdown and `/api` count as requests. The settings in the
table above are read when the site is built; those of `/api` go in with `--var NAME:value`.

On Cloudflare Pages: a project with build command `npm ci && npm run build:site`, output directory
`apps/web/dist-site`, the `apps/web/functions` directory for `/api/prices`, and
`CRITORINO_CHECKOUT_ONLY=1` so the Function never accepts link creation. Pages serves
`/developers` from `developers.html` without a rule. Short links are not offered on the public site:
every link is a full link, so the site stores nothing.

On a VPS: build with `npm run build:site`, then run the server in site mode behind any reverse
proxy that terminates HTTPS. It serves the same pages, `/api/config` and `/api/prices`, and refuses
to start if the console is also enabled.

```ini
Environment=CRITORINO_SITE=on
Environment=CRITORINO_CONSOLE=off
Environment=CRITORINO_WEB_DIST=/opt/critorino/apps/web/dist-site
Environment=PORT=3005
```

With Caddy, the whole proxy is two lines: `critorino.example { reverse_proxy 127.0.0.1:3005 }`.

On Vercel: the repository's `vercel.json` runs `npm run build:vercel`. Set the project variable
`CRITORINO_VERCEL=site` for the public site (leave it unset for the checkout only), plus
`CRITORINO_SITE_URL` and the other build settings above. Vercel serves the pages as static files;
prices come straight from the public price feed in the visitor's browser, and links are always full
links.

---

## A tunnel, from a machine that is not publicly reachable

For a laptop, a phone hotspot or a home server. `docs/LINK-ADDRESS.md` compares this with the other two
choices. With `cloudflared` installed, one setting does it:

```bash
CRITORINO_TUNNEL=on ./target/release/critorino-server
```

It opens a tunnel to a checkout-only port (3002 unless `CRITORINO_CHECKOUT_PORT` says otherwise), and the
console uses the address by itself. Stopping the server closes the tunnel and ends its links.

> [!WARNING]
> A relay terminates TLS. Whoever runs it could, in principle, rewrite the page in transit,
> including the receiving address. Keep tunnel sessions short, put a deadline on every link, and use
> a host you control for anything beyond low-value or in-person sales.

---

## Before you take real payments

1. `npm test`, `npm run test:server` and `npm run build:web`. The tests need no network.
2. Confirm `/api/health` reports the chain environment you expect.
3. Create a link and open it **on a phone, over the public URL**. This catches a wrong
   `CRITORINO_PUBLIC_URL`.
4. Check the QR scans from a real camera at arm's length.
5. Confirm HTTPS on the checkout. Over plain HTTP an attacker on the path can rewrite the receiving
   address.
6. Send one small real payment end to end, and move it back out.

See [SECURITY.md](./SECURITY.md) for the threat model and [INTEGRATION.md](./INTEGRATION.md) for
wiring it to a store.
