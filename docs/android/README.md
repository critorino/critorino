# Android app

The self-hosted console as an app: watch your wallets, make payment links, take cards, buy, swap and send.
About 2 MB. No Google services, no accounts, no tracking.

## How it is put together

| Part | Where | What it does |
|---|---|---|
| Screens | `apps/web` built with `--mode app` | The same console as on a computer |
| Shell | `apps/android/src` | Web view, phrase screen, notifications, saving files |
| Core | `apps/android/core` (Rust) | Keys and signing. The only code that sees the recovery phrase |
| Watcher | `WatchService.java` and `apps/web/src/watch` | Checks open requests once a minute and notifies when money arrives |

## What happens when you send

1. The web screen checks the transfer with the network, without any key.
2. The phone opens its own screen: how much, which network, the full address, the most it can cost. Screenshots
   and screen recording are blocked there. The coin, network and contract names come from a table in the app, not
   from the web screen.
3. You type the recovery phrase, or use your fingerprint if you saved a key (below). Rust derives the keys, checks they belong to the watched wallet and wipes
   the phrase.
4. For each transaction, Rust reads the recipient, token, amount, network and fee itself. Anything that differs
   from what you approved is refused.
5. When the send ends, or after ten minutes, the keys are wiped. A list of people gets 15 seconds more for each of them.

Paying a list shows every person, amount and address in one approval. The core signs each line once.

Creating or connecting a wallet uses the same phone screen. The app keeps only keys that watch: public keys, and the view key for Monero.

What it cannot protect against: a malicious keyboard app or a phone that is already compromised. Android may
also keep typed text in memory for a while; the copies the app and the core make are wiped.

Moving funds from an address of another wallet asks for its private key on the same phone screen.

## The payment watcher

Starts when you create a payment link and shows a permanent notification while it runs, as Android requires.
It reads public blockchains only, for the addresses of your open requests, for at most 24 hours each, and stops
itself when they are paid or expire. Android may delay it on some phones with aggressive battery saving; the
app reads everything again when you open it.

## A key saved on the phone

Optional, on Android 11 or newer with a screen lock. Under Keys, "Save a key" opens the app's own screen: the person picks
networks and a daily limit and types the phrase once. The core returns one key per network group (`saved.rs`), which
`SavedKeys.java` encrypts with an AES key made inside the Android Keystore, in StrongBox when the phone has it. That key
works once after each fingerprint or face, or the screen lock when the phone has neither, and Android destroys it when a
fingerprint or face is added. `Recipients.java` marks new addresses and flags look-alikes. What it protects against, and
what it does not, is in [SECURITY.md](../SECURITY.md).

## Build it

You need Node 22.18 or newer, a JDK 17 or newer, Rust with the Android targets, and the Android SDK with
build-tools, a platform and an NDK. No Gradle and no Android Studio.

```bash
rustup target add aarch64-linux-android armv7-linux-androideabi x86_64-linux-android
npm ci
JAVA_HOME=/path/to/jdk ANDROID_HOME=/path/to/sdk node apps/android/build.ts
```

The app lands in `apps/android/build/`, signed with a test key made on your computer. `--unsigned` leaves signing to
someone else.

Once a day, while it is open, the copy from the site asks `https://critorino.com/downloads.json` for the newest version and says so, or that
the phone's has a security problem. A switch on its first screen and in Settings turns that off. `--unsigned` and `--store` builds
never ask: F-Droid tells people itself, and marks apps that check on their own.
`--dev` allows screenshots of the phrase screen and web debugging, and must never be published.

## The signing key

Android installs an update only when the same key signed it as the version already on the phone. The key is a file
with a password, and whoever publishes the app makes it once:

```bash
JAVA_HOME=/path/to/jdk npm run android:key
```

It asks for a password and writes `critorino-keys/critorino-android.keystore` in your home folder, outside this
repository, with its public fingerprint in a text file beside it. `CRITORINO_KEYSTORE` chooses another place.

- **Keep two copies of the file away from the computer, and the password on paper somewhere else.** Without either one
  the app can never be updated: people would have to uninstall it and install a new one.
- **Never upload it or send it.** With the file and the password, anyone can sign an update that phones accept.
- It carries no name or email, only the app's name.

`npm run release` then asks for the password and includes the Android app. In an unattended build, set
`CRITORINO_KEYSTORE_PASSWORD`. A copy signed with the test key must never be published, since it could not be updated.

## Test it

- `cargo test -p critorino-core`: keys, addresses and signatures match the web console on every network, and
  altered transactions are refused. `node apps/android/core/tests/make-vectors.ts` rebuilds the reference file.

- `node tests/browser/phone.mjs`, `phone-keys.mjs`, `phone-monero.mjs`, `phone-letters.mjs` and `phone-memory.mjs` drive a
  `--dev` build on an emulator: a request until its notification, a saved key with real fingerprint prompts, payouts, Monero,
  large letters, and losing its pages for lack of memory, against a make-believe internet.

## F-Droid

- Everything is free software and builds from this repository. The listing text is in `fastlane/metadata`.
- The draft build recipe is `docs/android/fdroid.yml`. It goes to F-Droid's own repository once this one is public.
- F-Droid builds the app itself. By default it signs with a key of its own, and then the F-Droid copy and the one from
  the site cannot update each other. If its build matches a file made with `--store` byte for byte, it can publish that file
  with your signature instead (`Binaries` and `AllowedAPKSigningKeys` in the recipe), so both update each other.
- Expect the **Non-Free Network Services** label: cards, purchases and swaps use services whose code is private.
  Watching, payment links and sending do not.
