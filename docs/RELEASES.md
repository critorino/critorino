# Program files

`npm run release` builds everything a person can download into `release/`:

| File | For |
|---|---|
| `critorino-<version>-windows-x64.exe` | Windows 10 and 11. One file, nothing to install |
| `critorino_<version>_amd64.deb`, `..._arm64.deb` | Debian, Ubuntu, Mint and relatives |
| `critorino-<version>-linux-x64.tar.gz`, `...-arm64.tar.gz` | Any other Linux. One program that needs no libraries |
| `critorino-<version>-android.apk` | Android, straight from the site. Only when it is signed with your own key |
| `SHA256SUMS`, `downloads.json` | Checksums, and the list the site's download section reads |
| `THIRD-PARTY.txt` | Licences of the open-source work inside the programs |

F-Droid builds the Android app again from the public code (`docs/android/README.md`). It asks for six months of public
development first, so until then the site offers the file above.

## What the program is

The same server that runs on a VPS, with the built pages inside the file.

**On Windows** it is an app with its own window (cargo feature `window`). It uses the web view that comes with
Windows 11 and most copies of Windows 10, and offers Microsoft's page when it is missing.

- Pages go from the program straight to its window. No port is open, so no other program or website can reach it.
- If you close it while a payment is awaited, it stays next to the clock, says when the money arrives and then ends.
- `--browser` opens the console in your browser instead, at `http://localhost:3001`. `--no-browser` works as a server.
- It is portable: it installs nothing, asks for no administrator permission and runs from any folder. To remove it, delete
  the file and the folder below. One registry key stays, `HKCU\Software\Classes\AppUserModelId\Critorino.Desktop`, with its name and
  picture: Windows shows notifications only from programs it can name.

**On Linux** it opens the console at `http://localhost:3001` in the default browser (cargo feature `embedded`). It
listens on this computer only. Closing its window stops it, and opening it twice shows the running one again.

On both:

- Your public keys and requests are kept encrypted in the app or the browser. Make a backup in Settings: clearing the
  browser's data, or deleting the folder below, deletes them.
- Files are kept in `%LOCALAPPDATA%\Critorino` on Windows and `~/.local/share/critorino` on Linux. `CRITORINO_DATA` names another
  folder, for example one on a USB stick.
- Once a day, while it is open, it asks `https://critorino.com/downloads.json` for the newest version and says so if there is one,
  or that yours has a security problem. The site sees the computer's internet address and nothing else. It never downloads
  or runs anything by itself. A switch on the first screen and in Settings turns it off, and so does `CRITORINO_UPDATES=off`.
- To change to a new version, close the program and open the new file, or install the new package. Your data stays.
- Every setting in `docs/DEPLOYMENT.md` works here too. `--version` prints the version.

## Build it yourself

You need Node 24, Rust, and for the Linux files Zig with `cargo install cargo-zigbuild` and
`rustup target add x86_64-unknown-linux-musl aarch64-unknown-linux-musl`. Then:

```bash
npm ci
npm run release
```

On Windows this builds all of it. On Linux it builds the Linux files. To build only the program for your
own system, without Zig:

```bash
npm run build:web
cargo build --release -p critorino-server --features window     # Windows
cargo build --release -p critorino-server --features embedded   # Linux
```

## Check a download

Compare the file's checksum with `SHA256SUMS` on the GitHub release:

```bash
sha256sum critorino_0.1.2_amd64.deb                          # Linux
certutil -hashfile critorino-0.1.2-windows-x64.exe SHA256    # Windows
```

Windows shows "Windows protected your PC" for programs few people have opened yet. It goes away as more
people run the same file; it is not a sign of a problem, and it is not proof of safety either. The checksum is.

## Publish a version

1. Set the same version in `package.json`, `apps/server/Cargo.toml` and `apps/android/version.json`, and write its notes at the
   top of `CHANGELOG.md`. The script stops if they differ. If it fixes a security problem, put that under `### Security`:
   programs older than it then tell people to change before they move money.
2. Commit, then `npm run release`. Once you have made the app's signing key (`docs/android/README.md`), it asks for that
   password and includes the Android app. Without the key it leaves the app out.
3. On GitHub, make a release named `v<version>` and upload every file in `release/`.
4. Copy `release/downloads.json` to `apps/web/site/downloads.json` and commit it. Do this only after
   the upload: the site offers exactly the files in that list, and the programs people have announce its version.
5. Build the site with `CRITORINO_REPO_URL` set, and `CRITORINO_FDROID_URL` once the app is listed there.
   Without a repository address the site has no download section.
