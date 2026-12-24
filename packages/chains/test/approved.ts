import assert from "node:assert/strict";

import { ed25519 } from "@noble/curves/ed25519.js";
import { SigningKey, Transaction, TypedDataEncoder, sha256 } from "ethers";

import { base58Decode } from "@critorino/core/base58";

import { signPlan } from "../src/bitcoin.ts";
import type { SpendingKey } from "../src/keys.ts";
import type { ApprovedSigner } from "../src/signer.ts";

/* Stands in for the phone: it holds the keys apart and signs only what it is handed, so a test fails when what reaches it is
   not the whole transaction. The phone's own core is checked against the same signatures in apps/android/core/tests. */

const compact = (signature: { r: string; s: string; yParity: number }): string => `${signature.r.slice(2)}${signature.s.slice(2)}0${signature.yParity}`;

export function approvedBy(keys: readonly SpendingKey[], options: { mainnet?: boolean; chainId?: number; token?: string } = {}): SpendingKey[] {
  const held = (address: string): SpendingKey => {
    const key = keys.find((entry) => entry.address === address);
    assert.ok(key, `the phone holds no key for ${address}`);
    return key;
  };
  const signer: ApprovedSigner = {
    async evm(address, unsigned) {
      const transaction = Transaction.from(unsigned);
      assert.ok(transaction.to && transaction.gasLimit > 0n && transaction.chainId > 0n, "an empty transaction reached the phone");
      return compact(new SigningKey(held(address).privateKey).sign(transaction.unsignedHash));
    },
    async authorization(address, message) {
      const digest = TypedDataEncoder.hash(
        { name: message.name, version: message.version, chainId: options.chainId ?? 1, verifyingContract: options.token ?? "" },
        { TransferWithAuthorization: ["address from", "address to", "uint256 value", "uint256 validAfter", "uint256 validBefore", "bytes32 nonce"].map((field) => ({ type: field.split(" ")[0]!, name: field.split(" ")[1]! })) },
        { from: address, to: message.to, value: message.value, validAfter: 0, validBefore: message.validBefore, nonce: message.nonce },
      );
      return compact(new SigningKey(held(address).privateKey).sign(digest));
    },
    async tron(address, raw) {
      assert.match(raw, /^[0-9a-f]{40,}$/i, "no transaction reached the phone");
      return compact(new SigningKey(held(address).privateKey).sign(sha256(`0x${raw}`)));
    },
    async solana(address, message) {
      assert.ok(message.length > 32, "no message reached the phone");
      return ed25519.sign(message, base58Decode(held(address).privateKey)!.slice(0, 32));
    },
    async bitcoin(spend) {
      const inputs = spend.inputs.map((input) => ({ ...input, value: BigInt(input.value), confirmed: true }));
      const [sendSats, changeSats] = [BigInt(spend.sendSats), BigInt(spend.changeSats)];
      const feeSats = inputs.reduce((sum, input) => sum + input.value, 0n) - sendSats - changeSats;
      return signPlan({ inputs, destination: spend.payouts?.[0]?.to ?? options.token ?? "", sendSats, changeSats, changeAddress: spend.changeAddress ?? "", feeSats, feeRate: 1, sweepAll: false, ...(spend.payouts ? { payouts: spend.payouts.map(({ to, amount }) => ({ to, amount: BigInt(amount) })) } : {}) }, keys, options.mainnet ?? true);
    },
  };
  return keys.map(({ index, address }) => ({ index, address, privateKey: "", signer }));
}
