# A Next.js store that takes crypto

Three products, a payment page and an order page that knows when the money arrived. No account to open, no database, and
no script in the customer's browser beyond Next.js itself. The money goes from your customer to your own wallet.

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https%3A%2F%2Fgithub.com%2Fcritorino%2Fcritorino%2Ftree%2Fmain%2Fexamples%2Fnextjs-store&project-name=my-store&repository-name=my-store&env=CRITORINO_KEY%2CWALLET_EVM&envDescription=A%20key%20needs%20no%20account.%20The%20wallet%20is%20your%20public%20address%2C%20never%20a%20private%20key.&envLink=https%3A%2F%2Fgithub.com%2Fcritorino%2Fcritorino%2Ftree%2Fmain%2Fexamples%2Fnextjs-store%23settings)

## Try it on your computer

You need Node 22.18 or newer.

```bash
npx create-next-app@latest my-store --example https://github.com/critorino/critorino/tree/main/examples/nextjs-store
cd my-store
npm run key      # a practice key, without an account
```

Open `.env.local` and put your wallet's public address in `WALLET_EVM`. Then:

```bash
npm run dev
```

Buy something, open the order at `http://localhost:3000/orders/...` and press **Pretend it is paid**. No real money moves
with a practice key.

## Take real money

1. Publish the store, with the button above or on any host that runs Next.js.
2. Run `npm run key -- https://your-store.example` with its address. It prints a live key and a webhook secret, once.
3. Save both in your host's settings, with your wallet, and publish again.

## Settings

| Name | What it is |
|---|---|
| `CRITORINO_KEY` | The key from `npm run key`, or from [your shop](https://critorino.com/shop). Keep it on the server |
| `CRITORINO_WEBHOOK_SECRET` | Proves that a notice comes from Critorino. Without it the order page still works, but `lib/deliver.ts` never runs |
| `WALLET_EVM` | Your address on Ethereum, Base and Polygon. It receives USDC and ETH |
| `WALLET_SOLANA`, `WALLET_BITCOIN` | Optional. Each one adds its coins |
| `CARDS` | `off`, `seller` (you pay the card fee) or `customer` (they pay it). [What cards cost and what your customer is asked](https://critorino.com/guides/card-payments) |

## Make it yours

| File | What to change |
|---|---|
| `lib/products.ts` | The name of the shop, the products and their prices |
| `lib/deliver.ts` | What happens when an order is paid: an email, a download, a message to the workshop |
| `lib/critorino.ts` | The coins you accept, and the deadline to pay |
| `app/art.tsx` | The drawings. Put your photographs here |

## Before you sell a lot

- One address serves one customer at a time on each network. When two people buy at once, the second is offered your
  other coins. Solana has no such limit. To remove it everywhere, [give the API more addresses](https://critorino.com/api#where-addresses-come-from)
  and delete `address` in `lib/critorino.ts`.
- A visit to the order page proves nothing. Deliver only from `lib/deliver.ts`, or when the status is `paid`.
- Crypto payments can't be reversed. To refund somebody, send the money back from your wallet.
