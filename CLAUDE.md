# CLAUDE.md

Read [AGENTS.md](./AGENTS.md) first. It holds the layout, the rules and the facts that catch people out.

```bash
npm run build:web                        # console and checkout into apps/web/dist
npm run build:site                       # the public website into apps/web/dist-site
npm run dev:web                          # live reload on :5173, /api from the server on :3001
npm start                                # build and run the server
CRITORINO_CHAIN_ENV=testnet npm start    # on test networks
npm run release                          # programs for Windows and Linux (docs/RELEASES.md)
```

On Windows under Git Bash, call npm as `npm.cmd`.

- Networks live in `packages/core/src/networks.ts` and reach the pages when they are built: rebuild after editing.
- The server reads its `CRITORINO_*` settings once, at start.
- `packages/core` and `packages/chains` run in Node without a build, so their logic can be tried directly.
- Test coins are limited. Read existing transactions instead of sending new ones, and ask before any broadcast.
- A recovery phrase that has appeared in a conversation is compromised. Never fund it on a real network.
