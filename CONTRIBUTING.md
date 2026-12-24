# Contributing

Thank you for helping. This software moves money that nobody can recover, so changes are small, tested and honest.

## Before you start

- **A bug or an idea:** open an issue first for anything larger than a fix.
- **A security problem:** open a private security advisory, not an issue. See [Security](./docs/SECURITY.md).
- **How the code is laid out and the rules it follows:** [AGENTS.md](./AGENTS.md) and
  [Architecture](./docs/ARCHITECTURE.md). They apply to people and AI assistants alike.

## Set up

You need Node 24 and Rust.

```bash
npm ci
npm run build:web
CRITORINO_CHAIN_ENV=testnet npm start     # http://localhost:3001, on test networks
npm run dev:web                           # in another terminal: live reload on :5173
```

## Send a change

1. Keep it to one purpose.
2. Run what the automatic checks run:

   ```bash
   npm run check
   npm run build:web && cargo build -p critorino-server
   npm test
   npm run test:server
   ```

3. Open the page you changed, on a phone width too, and say in the pull request what you looked at.
4. If you changed how something works, change its guide in `docs/` in the same pull request.

## What gets asked in review

- **Is every number on screen real?** Nothing invented, and unknown is shown as unknown.
- **Would a test fail without this change?** The bugs that matter here are silent: a rounded-down quote, an old
  balance read as a payment, a wrong contract read as an empty wallet.
- **Does it add a dependency?** Say why the platform is not enough. Fewer parts are easier to trust.
- **Does it touch keys?** No server may ever receive one.
- **Did an English text on a public page change?** Its Spanish needs to change too, or the site will not build.

By contributing you agree that your work is published under the MIT licence.
