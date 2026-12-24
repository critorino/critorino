# Browser tests

They drive the console, the payment page, Buy, Swap and the public site in Chrome, Firefox, Safari's engine, an iPhone
and an Android phone. `world.ts` stands in for the internet: blockchains, prices and services answer what each test
tells them, so a test can "send" money and nothing leaves the computer. A request to anything else fails the test.

They are a separate package, because the browsers weigh several hundred megabytes. From the repository's root:

```bash
npm run build:web
CRITORINO_API=on CRITORINO_BUY=on CRITORINO_SWAP=on CRITORINO_CARDS=on CRITORINO_REPO_URL=https://github.com/critorino/critorino npm run build:site
cargo build --release -p critorino-server
cd tests/browser
npm install && npm run browsers
npm test                                  # everything
npx playwright test --project=safari pay  # one file in one browser
```

Every test also fails when a page logs an error, breaks its own security policy or is wider than the screen, and the
site's pages are checked with axe for accessibility.

The Windows app has its own script, because it needs a real desktop:

```bash
cargo build --release -p critorino-server --features window --target x86_64-pc-windows-msvc
node desktop.mjs ../../target/x86_64-pc-windows-msvc/release/critorino-server.exe
```

The Android app has four, for an emulator with a build made with `--dev`:

```bash
node phone.mjs              # a request, the app in the background, the notification
node phone-keys.mjs         # a saved key: needs a screen lock and one fingerprint, added in Settings as finger 1
node phone-new-finger.mjs   # after adding a second fingerprint: the saved key must be gone
```

`helpers.ts` uses a recovery phrase that is published in many tools. Never put money in it.
