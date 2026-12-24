# Keys and signing (`packages/chains`)

Everything that touches a key lives in this package. It runs on the owner's own device, in the
browser or in the Android app. No server ever imports it.

## Modules

| Module | Holds |
|---|---|
| `keys.ts` | Phrase handling, watch-only derivation, spending keys, imported keys, address validation |
| `evm.ts` | Balances (Multicall3), native and token sweeps, gasless USDC |
| `tron.ts` | TronGrid client, transfer building with verification, sweeps, fee-wallet funding |
| `protobuf.ts` | The minimal reader `tron.ts` uses to check what it signs |
| `bitcoin.ts` | Esplora client, UTXO planning, signing, broadcast |
| `solana.ts` | ed25519 derivation (SLIP-10), address checks, balances, Solana Pay reference lookup, transaction reading |
| `addresses.ts` | One address check per network, used by the checkout and the request page |
| `history.ts` | Read-only transaction history per network |
| `types.ts` | Shared types and the JSON reader that turns network failures into errors |

## Derivation

| Chain | Account path | Address at index `i` | Watch key |
|---|---|---|---|
| EVM (all EVM networks) | `m/44'/60'/0'/0` | child `i` | `xpub` |
| TRON | `m/44'/195'/0'/0` | child `i`, re-encoded base58 with `0x41` | `xpub` |
| Bitcoin mainnet | `m/84'/0'/0'` | `0/i`, P2WPKH | `zpub` |
| Bitcoin testnet | `m/84'/1'/0'` | `0/i`, P2WPKH | `vpub` |
| Solana (main and devnet) | `m/44'/501'/i'/0'` | SLIP-10 ed25519, base58 public key | none: a stored list |

Solana keys are all hardened, so no public key yields more addresses. The tests pin the SLIP-10
vectors and the address Phantom shows for `abandon ... about`. A Solana address must be a point on
the curve and not of small order, which refuses token accounts and the system address. Program
addresses are often ordinary curve points, so the common ones (the token programs, memo, stake,
vote, loader, sysvars) are refused by name. Any other program address still passes; the checkout's
warning to send only to the listed network is the remaining guard.

These paths are a contract with every address already given to a customer. The tests pin them to the
published BIP-44 and BIP-84 vectors for the phrase `abandon ... about`.

`zpub` and `vpub` are the same key as an `xpub` or `tpub` with different version bytes, so the key is
re-versioned before parsing.

## Spending keys

A `SpendingKey` is `{ index, address, privateKey }`. It comes from one of two places:

- `spendingKeyAt(phrase, chain, index)`: a derived address. `index` is the derivation index.
- `importedEvmKey`, `importedTronKey`, `importedBitcoinKey`: an outside address to empty into
  the wallet. `index` is `null`.

Every sweep function takes a list of spending keys, so a pool sweep and an imported-key sweep run
through the same code. There is one build-sign-broadcast path per chain.

The phrase and keys are held only for the duration of a call. JavaScript strings cannot be wiped, so
the protection is short lifetime and never writing them anywhere. Byte arrays used for Bitcoin
signing are zeroed after use.

Input checks, in the order a person makes the mistakes:

- A phrase pasted where a private key is expected is refused by name.
- A private key must be 64 hex characters and inside the secp256k1 range (zero is refused).
- A WIF key for the other Bitcoin network is reported as such, not as "invalid".
- A watch session refuses `xprv`-style keys and anything that looks like a phrase.

## What is verified before signing

| Chain | Who builds the transaction | Checked before signing |
|---|---|---|
| EVM | This package (ethers) | Destination format; gas price against the ceiling approved in the simulation |
| TRON | The TronGrid node | `sha256(raw_data_hex) == txID`; exactly one contract; contract type; sender; recipient; amount; token contract; no TRX attached to a token call; fee limit not above the requested one |
| Bitcoin | This package (`@scure/btc-signer`) | Every input's key controls its address; destination valid for the network; inputs minus outputs equals the planned fee; fee not larger than the amount sent |

TRON is the one chain where a remote service builds what is signed. Signing its `txID` without
reading the transaction would let a compromised endpoint substitute its own recipient, so the
transaction is decoded and compared field by field. Anything unexpected is refused, and the address
is reported as failed while the rest of the sweep continues.

Bitcoin inputs are SegWit v0, whose signatures commit to the input amount, so an API that lies
about a UTXO value produces an invalid transaction rather than a larger fee.

## Fees

- **EVM native sends** keep `21000 x gas price x 1.25` behind.
- **EVM token sends** estimate gas per transfer with a 25% margin. Without gas on the address the
  options are a gasless authorisation (USDC on the networks in `GASLESS_TOKENS`, relayed by the fee
  wallet), a top-up from the fee wallet, or a skip that states the shortfall.
- **TRON native sends** keep the reserve unless the account still has its free daily bandwidth, in
  which case the whole balance goes.
- **TRON token sends** have a fee limit of 40 TRX unless the caller sets one.
- **Bitcoin** reads the half-hour rate from the fee service. If it cannot be read, the person is
  asked for one. Rates above 1000 sat/vB are refused. Change at or under 546 sats goes to the fee.

## Failure reporting

- A sweep returns one `SweepEntry` per address with `sent`, `simulated`, `skipped` or `failed`.
  One address failing never stops the rest.
- Balances that cannot be read are `null` (unknown), never `0`.
- History failures are listed per network beside the rows that did load.
- Everything defaults to a dry run. Broadcasting needs `dryRun: false`.

## The fee wallet

Index 0 of each chain is the fee wallet. It pays gas for token transfers, relays
gasless authorisations and activates TRON addresses. Funding always checks the total first and
refuses before the first transfer if the fee wallet cannot cover every address.
