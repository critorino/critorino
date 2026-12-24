// Writes tests/vectors.json from the web console's own signing code, so the Rust core can be checked against it.
// Run: node apps/android/core/tests/make-vectors.ts
import { writeFileSync } from "node:fs";
import { TEST_NETWORK, WIF } from "@scure/btc-signer";
import { Interface, Signature, Transaction, TypedDataEncoder, Wallet, getBytes, hexlify, sha256 } from "ethers";

import { base58Decode, base58Encode } from "../../../../packages/core/src/base58.ts";

import { signPlan } from "../../../../packages/chains/src/bitcoin.ts";
import { publicKeysFromMnemonic, spendingKeyAt, tronToHex } from "../../../../packages/chains/src/keys.ts";
import { moneroFromPhrase, moneroSeed } from "../../../../packages/chains/src/monero.ts";
import { compileMessage, createTokenAccountIdempotent, signTransaction, systemTransfer, tokenTransferChecked } from "../../../../packages/chains/src/solana-send.ts";
import { associatedTokenAddress, deriveSolanaAddresses, solanaKeyAt } from "../../../../packages/chains/src/solana.ts";
import { signTronTransaction } from "../../../../packages/chains/src/tron.ts";

const phrase = "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const evm = (index: number) => spendingKeyAt(phrase, "EVM", index);
const tron = (index: number) => spendingKeyAt(phrase, "TRON", index);
const btc = (index: number, mainnet = true) => spendingKeyAt(phrase, "BITCOIN", index, { mainnet });
const sol = (index: number) => solanaKeyAt(phrase, index);
const compact = (signature: { r: string; s: string; yParity: 0 | 1 }): string => `${signature.r.slice(2)}${signature.s.slice(2)}0${signature.yParity}`;

const TO = "0x505e71695E9bc45943c58adEC1650577BcA68fD9";
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const erc20 = new Interface(["function transfer(address,uint256)", "function transferWithAuthorization(address,address,uint256,uint256,uint256,bytes32,uint8,bytes32,bytes32)"]);
const evmTx = async (index: number, fields: object) => {
  const tx = Transaction.from({ chainId: 8453, nonce: 7, gasLimit: 65_000, ...fields });
  const signed = Transaction.from(await new Wallet(evm(index).privateKey).signTransaction(tx));
  return { address: evm(index).address, unsigned: tx.unsignedSerialized, signature: compact(signed.signature!) };
};
const fees = { type: 2, maxFeePerGas: 2_000_000_000n, maxPriorityFeePerGas: 1_000_000n };

const varint = (value: bigint): number[] => { const out: number[] = []; let left = value; do { const byte = Number(left & 127n); left >>= 7n; out.push(left ? byte | 128 : byte); } while (left); return out; };
const num = (field: number, value: bigint): number[] => [...varint(BigInt(field << 3)), ...varint(value)];
const len = (field: number, bytes: number[]): number[] => [...varint(BigInt((field << 3) | 2)), ...varint(BigInt(bytes.length)), ...bytes];
const hex = (text: string): number[] => [...Buffer.from(text, "hex")];
const utf = (text: string): number[] => [...Buffer.from(text)];
const tronRaw = (type: number, name: string, body: number[], fee = 0n): string => Buffer.from([...len(1, [1, 2]), ...len(11, [...num(1, BigInt(type)), ...len(2, [...len(1, utf(`type.googleapis.com/protocol.${name}`)), ...len(2, body)])]), ...num(14, 1_800_000_000_000n), ...(fee ? num(18, fee) : [])]).toString("hex");
const signTron = (index: number, raw: string) => ({ address: tron(index).address, raw, signature: signTronTransaction({ txID: sha256(`0x${raw}`).slice(2), raw_data: {}, raw_data_hex: raw } as never, tron(index).privateKey).signature![0]! });
const TRON_TO = tron(9).address;
const USDT_TRON = "TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t";

const blockhash = deriveSolanaAddresses(phrase, 30, 1)[0]!.address;
const SOL_TO = sol(9).address;
const MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const signSol = (payer: number, owner: number, instructions: Parameters<typeof compileMessage>[1]) => {
  const message = compileMessage(sol(payer).address, instructions, blockhash);
  const signed = signTransaction(message, [sol(payer), sol(owner)]);
  return { message: hexlify(message.bytes).slice(2), signers: message.signers.map((address, position) => ({ address, signature: Buffer.from(signed.slice(1 + position * 64, 65 + position * 64)).toString("hex") })) };
};

const inputs = [{ txid: "11".repeat(32), vout: 1, value: 60_000n, address: btc(0).address, confirmed: true }, { txid: "2a".repeat(32), vout: 0, value: 50_000n, address: btc(3).address, confirmed: true }];
const plan = { inputs, destination: "bc1p5cyxnuxmeuwuvkwfem96lqzszd02n6xdcjrs20cac6yqjjwudpxqkedrcr", sendSats: 90_000n, changeAddress: btc(0).address, changeSats: 19_000n, feeSats: 1_000n, feeRate: 5, sweepAll: false };
const signedBtc = signPlan(plan, [btc(0), btc(3)], true);

const authorization = { from: evm(3).address, to: TO, value: 5_000_000n, validAfter: 0n, validBefore: 1_800_003_600n, nonce: `0x${"ab".repeat(32)}` };
const domain = { name: "USD Coin", version: "2", chainId: 8453, verifyingContract: USDC };
const types = { TransferWithAuthorization: [{ name: "from", type: "address" }, { name: "to", type: "address" }, { name: "value", type: "uint256" }, { name: "validAfter", type: "uint256" }, { name: "validBefore", type: "uint256" }, { name: "nonce", type: "bytes32" }] };
const authSignature = Signature.from(await new Wallet(evm(3).privateKey).signTypedData(domain, types, authorization));

writeFileSync(new URL("./vectors.json", import.meta.url), `${JSON.stringify({
  phrase,
  mainnet: { ...publicKeysFromMnemonic(phrase), solAddresses: deriveSolanaAddresses(phrase, 0, 3).map((entry) => entry.address), monero: moneroFromPhrase(phrase) },
  moneroWords: (await moneroSeed(phrase)).join(" "),
  testnet: { ...publicKeysFromMnemonic(phrase, { mainnet: false }) },
  outside: { evm: evm(3).privateKey, tron: tron(3).privateKey.slice(2), btc: WIF().encode(getBytes(btc(3).privateKey)), btcTest: WIF(TEST_NETWORK).encode(getBytes(btc(3, false).privateKey)), sol: base58Encode(new Uint8Array([...base58Decode(sol(3).privateKey)!, ...base58Decode(sol(3).address)!])) },
  addresses: { evm: [0, 3].map((i) => evm(i).address), tron: [0, 3].map((i) => tron(i).address), btc: [0, 3].map((i) => btc(i).address), btcTest: [0, 3].map((i) => btc(i, false).address), sol: [0, 3].map((i) => sol(i).address) },
  evm: {
    to: TO, token: USDC,
    native: await evmTx(3, { ...fees, to: TO, value: 1_000_000_000_000_000n }),
    legacy: await evmTx(3, { type: 0, gasPrice: 2_000_000_000n, to: TO, value: 5n }),
    transfer: await evmTx(3, { ...fees, to: USDC, data: erc20.encodeFunctionData("transfer", [TO, 5_000_000n]) }),
    funding: await evmTx(0, { ...fees, to: evm(3).address, value: 100_000_000_000_000n }),
    relayed: await evmTx(0, { ...fees, to: USDC, data: erc20.encodeFunctionData("transferWithAuthorization", [authorization.from, TO, authorization.value, 0n, authorization.validBefore, authorization.nonce, authSignature.v, authSignature.r, authSignature.s]) }),
    authorization: { address: evm(3).address, digest: TypedDataEncoder.hash(domain, types, authorization), message: { name: domain.name, version: domain.version, to: TO, value: "5000000", validBefore: String(authorization.validBefore), nonce: authorization.nonce }, signature: compact(authSignature) },
  },
  tron: {
    to: TRON_TO, token: USDT_TRON,
    transfer: signTron(3, tronRaw(31, "TriggerSmartContract", [...len(1, hex(tronToHex(tron(3).address))), ...len(2, hex(tronToHex(USDT_TRON))), ...len(4, hex(`a9059cbb${"0".repeat(24)}${tronToHex(TRON_TO).slice(2)}${(5_000_000).toString(16).padStart(64, "0")}`))], 40_000_000n)),
    native: signTron(3, tronRaw(1, "TransferContract", [...len(1, hex(tronToHex(tron(3).address))), ...len(2, hex(tronToHex(TRON_TO))), ...num(3, 7_000_000n)])),
    funding: signTron(0, tronRaw(1, "TransferContract", [...len(1, hex(tronToHex(tron(0).address))), ...len(2, hex(tronToHex(tron(3).address))), ...num(3, 2_000_000n)])),
  },
  solana: {
    to: SOL_TO, token: MINT,
    native: signSol(3, 3, [systemTransfer(sol(3).address, SOL_TO, 123_456n)]),
    transfer: signSol(0, 3, [createTokenAccountIdempotent(sol(0).address, SOL_TO, MINT), tokenTransferChecked(associatedTokenAddress(sol(3).address, MINT), MINT, associatedTokenAddress(SOL_TO, MINT), sol(3).address, 5_000_000n, 6)]),
  },
  bitcoin: { to: plan.destination, inputs: inputs.map((input) => ({ txid: input.txid, vout: input.vout, value: String(input.value), address: input.address })), sendSats: "90000", changeSats: "19000", changeAddress: plan.changeAddress, hex: signedBtc.hex, txid: signedBtc.txid },
}, null, 2)}\n`);
