# Add payments to an app you build with AI

Give your assistant one paragraph and your app can take crypto. It works in Lovable, Replit, Bolt, Cursor, Claude Code
and Codex, because a payment link is only text: no account to open and no secret key to hide.

## What to paste

Change the address and the name first. The address must be yours.

```prompt
Read %SITE_URL%/docs/agents.md and %SITE_URL%/docs/links.md.
Add a "Pay with crypto" button to my checkout. It opens a Critorino payment link for the order total in dollars, to my address 0xYourAddress on Base, with "My App" as the name, the order number as ref, and the order page as return.
Mark an order as paid only after checking the address on the blockchain. A visit to the return page does not prove anything.
Never ask me for a private key or a recovery phrase.
```

If your assistant works in a terminal, this teaches it the same and more: `npx skills add critorino/critorino`.

## What you get

- A button that opens a checkout with the order, the amount and the coins you accept.
- Money in your own wallet as soon as your customer pays, with no Critorino fee.
- The same link can take cards: add `card=seller` and a Polygon address. The card provider may ask your customer for
  ID, so [read what they will see](/guides/card-payments) first.

## The mistake to avoid

Two customers paying the same address at the same time can't be told apart. Ask your assistant for one of these:

- **A few addresses**, and one per open order. Most wallets can create more.
- **Solana**, where every link carries its own reference, so one address is enough.
<!--api-->- **The payments API**, which hands out your addresses and tells your server who paid.<!--/api-->

<!--api-->## Subscriptions, credits and downloads

To charge by the month or sell packs of credits, create a product in [your shop](/shop). It gives you a text like the
one above, already filled in, and your app needs no server and no secret key.
[How it works](/guides/subscriptions-and-credits).

## Connect the payments API

The [API](/api) watches your addresses and calls your app when money arrives. It also works as an MCP server, so your
assistant can create and check payments while it builds. [Get a key](/api#start) and start with a test one
(`crt_test_`), which uses no real money.

The address of the server is `%API_URL%/mcp`.

Starting a store from nothing? Ask your assistant to begin with the
[Next.js starter](https://github.com/critorino/critorino/tree/main/examples/nextjs-store). It has products, order pages and a
webhook that checks its signature, and it needs no database.

```bash
npx create-next-app@latest my-store --example https://github.com/critorino/critorino/tree/main/examples/nextjs-store
```

| Tool | Where to add it |
|---|---|
| Lovable | Connectors, Add custom, MCP server. Choose "Bearer token or API key" and paste the key |
| Replit | Settings, Integrations, Your integrations, Add custom, Add personal MCP server. In Advanced settings add the header `Authorization` with `Bearer` and your key |
| Bolt | The plus icon in the chat, Connectors, Manage connectors, Custom MCP server. Choose HTTP and "API key" |
| Cursor, Claude Code, Codex | The lines below |

Cursor, in `.cursor/mcp.json`:

```json
{
  "mcpServers": {
    "critorino": {
      "url": "%API_URL%/mcp",
      "headers": { "Authorization": "Bearer ${env:CRITORINO_KEY}" }
    }
  }
}
```

Claude Code:

```bash
claude mcp add --transport http critorino %API_URL%/mcp \
  --header "Authorization: Bearer YOUR_KEY"
```

Codex, in `config.toml`:

```toml
[mcp_servers.critorino]
url = "%API_URL%/mcp"
bearer_token_env_var = "CRITORINO_KEY"
```

This connection is for building. Your finished app calls the API itself, with the key kept on its server and never in
the page.

With a key, an assistant can create, read and cancel payment requests and prepare purchases and swaps for a person to
pay. It can't move your money, because the key gives no access to your wallet.

<!--/api-->## Before you publish

1. Open a link yourself and check the address, letter by letter.
2. Pay a small amount and see it arrive in your wallet.
3. Open your return page without paying. The order must stay unpaid.
4. Write your refund rule on the page. Nobody can reverse a crypto payment.
