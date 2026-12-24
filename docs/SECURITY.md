# Security

You are the only one who can move your money. This software cannot recover a phrase, reverse a transfer or freeze
a payment. A mistake is final, so read this before using real funds.

## Where things are kept

| | Where | After a reload |
|---|---|---|
| Recovery phrase | In the browser tab, only while you send | Gone |
| Public keys, requests, last balances | In your browser, encrypted | Kept |
| A spending key, only if you choose to save one | On your phone or computer, encrypted | Kept |
| On the server | Settings, prices and short links | No keys, ever |

The console encrypts what it keeps with AES-256-GCM. The key comes from your passphrase (PBKDF2-SHA-256, 600,000
rounds) or is held by the browser itself, which protects a copied file but not someone using your computer. The
Android app asks for the phrase on its own screen, where the web page cannot read it.

## Saving a key, if you choose to

Typing 12 words for every transfer is safe and slow. Under Keys you can save a spending key on your own phone or
computer and approve with a fingerprint or a password instead. It is off until you turn it on.

- **What is saved is not your phrase.** It is one key for each group of networks you pick, taken from below a hardened
  step. Someone who stole and opened it could spend on those networks, and could not work out the words or the other keys.
- **On the phone** it is encrypted with a key that lives in the phone's secure hardware and works once after each
  fingerprint, face or screen unlock. If a fingerprint or face is added to the phone, that key is destroyed: someone
  who knows your PIN cannot add their own finger and spend.
- **On a computer** it is encrypted with a password of its own, stretched with Argon2id (64 MiB). A stolen file has to
  be guessed at about two seconds a try. Wrong passwords wait longer each time.
- **A daily limit** you set. Above it, the 12 words are asked for. It is sealed with the key, so editing files does not
  raise it. What was spent today is only counted by the app itself.
- **Every address is looked at.** A new one is marked. One that starts and ends like an address you used before, and is
  not it, is flagged: scammers send small amounts from such addresses so that you copy them.
- **Never in a backup, and never on another address.** A console opened from anywhere but your own device does not offer it.

Keep only what you use from day to day in a wallet with a saved key. On a computer, a bad program or browser extension
can read the password as you type it. The phone is the better place.

## What an attacker gets

| If they take over | They get | They do not get |
|---|---|---|
| The server | Your addresses, and the power to change the pages it serves | Your keys |
| A copy of your browser's data | Encrypted data | Anything without your passphrase, or a saved key without its password |
| Your browser **while you send** | Everything | |
| A payment link | That order's amount and addresses | Any other order |

Two rows deserve care. **The server** can serve a changed page that shows someone else's address, so keep it updated
and serve it over HTTPS. **The moment you send**, the phrase is in the tab's memory, where a bad browser extension
could read it: use a browser profile without extensions.

## How money gets lost

- **Losing the phrase.** Write it on paper before the first payment. There is no reset.
- **Two open requests on one address.** Nothing can say later which one was paid.
- **A public key you did not check.** A wrong one gives addresses nobody can spend from. Compare address 0 with the
  console first.
- **A test phrase used for real money.** It has probably been in a screenshot or a chat. Make a new one.
- **Typing the phrase anywhere else.** Only the send, create and connect screens ask for it. No person ever will.

## Running it

- **Keep the console private.** It has no login of its own. Leave it on `127.0.0.1` and reach it over SSH, a VPN or
  a gate such as Cloudflare Access, or set `CRITORINO_CONSOLE_SECRET` and put it
  [inside your own admin panel](./ADMIN-PANEL.md). Publish only the checkout port.
- **Use HTTPS for the checkout.** Without it, someone on the network can change the address a customer sees. The
  server refuses a plain `http://` public address unless it is this computer or a local network, and refuses plain
  `http://` blockchain endpoints.
- **Change to the new version when told.** The apps downloaded from the site ask it once a day, and warn you when
  yours has a known security problem. They never download or run anything: get the file yourself and compare its checksum.
- **Use your own blockchain endpoints** for real volume. The defaults are free and public, and can be slow or behind.

## Short links

A full link (`/pay#...`) keeps the whole order in a part of the address that browsers never send, so it appears in
no log. A short link (`/pay/CRT-4KTQ-9WHM`) is easier to print, but the server has to hold its order until it
expires, in memory or in the folder set by `CRITORINO_DATA`, and its number appears in access logs. Neither carries
a key. If an order must stay off the server, send the full link.

Only the console can create short links. The public port can read one, never write one.

## What the software checks

- Token contracts are verified when the server starts, because a wrong one reads as an empty wallet.
- A link is validated when it is opened as well as when it is made. A test link cannot be paid on the real networks,
  and an expired one offers no way to pay.
- A quote older than 15 minutes is made again and shown before anyone pays.
- In a browser wallet, the network is read again after switching, because some wallets say yes without switching.
- Every transfer is checked first and sent only after a second confirmation. TRON transactions, which a remote node
  builds, are decoded and compared before signing. A Bitcoin fee larger than the amount is refused.
- Fields for public keys refuse a recovery phrase.

## Limits

- No hardware wallets and no multisig yet. One phrase controls everything.
- Prices come from CoinGecko, and from DefiLlama when it does not answer. If neither does, the checkout refuses to quote a
  coin that moves.
- Polygon's test network has no history service, so history there shows as unavailable.
- Card payments, purchases and swaps depend on Critorino's services and their providers. They never receive your keys.

## Report a vulnerability

Open a private security advisory on the repository, not a public issue. Include the version, the network and how to
reproduce it. Leave out phrases, private keys and links to orders with real money.
