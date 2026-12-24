import { AbstractSigner, Contract, FetchRequest, getAddress, hexlify, Interface, isAddress, JsonRpcProvider, type Provider, randomBytes, Signature, Transaction, type TransactionLike, type TransactionRequest, Wallet } from "ethers";

import { formatAtomic } from "@critorino/core/amounts";

import type { SpendingKey } from "./keys.ts";
import type { ApprovedSigner } from "./signer.ts";
import type { SweepEntry } from "./types.ts";

export const MULTICALL3_ADDRESS = "0xcA11bde05977b3631167028862bE2a173976CA11";
export const NATIVE_TRANSFER_GAS = 21_000n;
const GAS_MARGIN_PERCENT = 125n;
/** A relayed transfer the phone has not signed yet cannot be measured, so the check counts on this much. */
const RELAY_GAS = 150_000n;
const ANSWER_TIMEOUT_MS = 20_000;
/** Networks that also charge for writing each transaction on Ethereum, on top of its gas. */
const WRITES_ON_ETHEREUM: ReadonlySet<number> = new Set([8453, 84532]);
const WRITING_FEE = { address: "0x420000000000000000000000000000000000000F", abi: new Interface(["function getL1FeeUpperBound(uint256 size) view returns (uint256)"]), size: 300n };

export const GASLESS_TOKENS: Readonly<Record<number, readonly string[]>> = {
  1: ["0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48"],
  8453: ["0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"],
  42161: ["0xaf88d065e77c8cc2239327c5edb3a432268e5831"],
  137: ["0x3c499c542cef5e3811e1192ce70d8cc03d5c3359"],
  11155111: ["0x1c7d4b196cb0c7b01d743fbc6116a902379c7238"],
  84532: ["0x036cbd53842c5426634e7929541ec2318f3dcf7e"],
  421614: ["0x75faf114eafb1bdbe2f0316df893fd58ce46aa4d"],
  80002: ["0x41e94eb019c0762f9bfcf9fb1e58725bfb0e7582"],
};

const ERC20 = new Interface([
  "function transfer(address to, uint256 amount) returns (bool)",
  "function balanceOf(address owner) view returns (uint256)",
]);
const MULTICALL = new Interface([
  "function aggregate3((address target, bool allowFailure, bytes callData)[] calls) view returns ((bool success, bytes returnData)[] returnData)",
  "function getEthBalance(address addr) view returns (uint256)",
]);
const EIP3009 = [
  "function transferWithAuthorization(address from, address to, uint256 value, uint256 validAfter, uint256 validBefore, bytes32 nonce, uint8 v, bytes32 r, bytes32 s)",
  "function authorizationState(address authorizer, bytes32 nonce) view returns (bool)",
  "function name() view returns (string)",
  "function version() view returns (string)",
];
const AUTHORIZATION_FIELDS = [
  { name: "from", type: "address" },
  { name: "to", type: "address" },
  { name: "value", type: "uint256" },
  { name: "validAfter", type: "uint256" },
  { name: "validBefore", type: "uint256" },
  { name: "nonce", type: "bytes32" },
];

export class EvmError extends Error {
  override name = "EvmError";
}

export interface EvmBalance {
  address: string;
  native: bigint | null;
  token: bigint | null;
}

export interface SignedAuthorization {
  from: string;
  to: string;
  value: bigint;
  validAfter: bigint;
  validBefore: bigint;
  nonce: string;
  v: number;
  r: string;
  s: string;
}

/** The first of these addresses that answers. Public ones come and go. */
export async function openEvm(rpcUrls: readonly string[], chainId: number): Promise<JsonRpcProvider> {
  for (const url of rpcUrls) {
    const request = new FetchRequest(url);
    request.timeout = ANSWER_TIMEOUT_MS;
    // Its memory of a quarter of a second also keeps failures, so after a lost answer the next transfer would seem lost too.
    const provider = new JsonRpcProvider(request, chainId, { staticNetwork: true, cacheTimeout: -1 });
    try {
      await provider.getBlockNumber();
      return provider;
    } catch {
      provider.destroy();
    }
  }
  throw new EvmError("The network does not answer right now. Try again in a minute.");
}

export function supportsGasless(chainId: number, token: string | null | undefined): boolean {
  return Boolean(token && GASLESS_TOKENS[chainId]?.includes(token.toLowerCase()));
}

/** The most a transaction offers for each unit of gas. The same number is set aside for it, so a price that moves on the way cannot leave it short. */
export interface GasOffer {
  price: bigint;
  fields: { gasPrice: bigint } | { maxFeePerGas: bigint; maxPriorityFeePerGas: bigint };
}

export async function gasOffer(provider: Provider, ceiling?: bigint): Promise<GasOffer> {
  const { maxFeePerGas, maxPriorityFeePerGas, gasPrice } = await provider.getFeeData();
  const price = maxFeePerGas ?? gasPrice;
  if (price === null || price <= 0n) throw new EvmError("The network did not report a gas price.");
  if (ceiling !== undefined && price > ceiling) throw new EvmError("The network's fee rose above the most you approved. Nothing was sent. Check again to see the new fee.");
  return { price, fields: maxFeePerGas === null ? { gasPrice: price } : { maxFeePerGas: price, maxPriorityFeePerGas: maxPriorityFeePerGas ?? 0n } };
}

/** Fees move between the check and the transfer. Past half again over what the check saw, somebody has to look first. */
export const offerCeiling = (offer: bigint): bigint => (offer * 3n) / 2n;

const withMargin = (gas: bigint): bigint => (gas * GAS_MARGIN_PERCENT) / 100n;

/** Between ordinary wallets it is always the same. A contract that receives, and Arbitrum, take more. */
async function nativeGas(provider: Provider, from: string, to: string): Promise<bigint> {
  const needed = await provider.estimateGas({ from, to, value: 1n });
  return needed === NATIVE_TRANSFER_GAS ? needed : withMargin(needed);
}

/** Twice the network's own upper bound, because it moves with Ethereum's fees. */
async function writingFee(provider: Provider, chainId: number): Promise<bigint> {
  if (!WRITES_ON_ETHEREUM.has(chainId)) return 0n;
  const answer = await provider.call({ to: WRITING_FEE.address, data: WRITING_FEE.abi.encodeFunctionData("getL1FeeUpperBound", [WRITING_FEE.size]) }).catch(() => "0x");
  return answer === "0x" ? 0n : BigInt(answer) * 2n;
}

export async function readEvmBalances(provider: Provider, addresses: readonly string[], token: string | null = null, batchSize = 400): Promise<EvmBalance[]> {
  const calls = addresses.flatMap((address) => [
    { address, kind: "native" as const, target: MULTICALL3_ADDRESS, callData: MULTICALL.encodeFunctionData("getEthBalance", [address]) },
    ...(token ? [{ address, kind: "token" as const, target: token, callData: ERC20.encodeFunctionData("balanceOf", [address]) }] : []),
  ]);
  const results = new Map<string, EvmBalance>(addresses.map((address) => [address, { address, native: null, token: null }]));
  try {
    for (let offset = 0; offset < calls.length; offset += batchSize) {
      const slice = calls.slice(offset, offset + batchSize);
      const data = MULTICALL.encodeFunctionData("aggregate3", [slice.map((call) => ({ target: call.target, allowFailure: true, callData: call.callData }))]);
      const [decoded] = MULTICALL.decodeFunctionResult("aggregate3", await provider.call({ to: MULTICALL3_ADDRESS, data })) as unknown as [[boolean, string][]];
      slice.forEach((call, position) => {
        const [success, returnData] = decoded[position] ?? [false, "0x"];
        if (!success || !returnData || returnData === "0x") return;
        const entry = results.get(call.address)!;
        entry[call.kind] = BigInt(returnData);
      });
    }
  } catch {
    const erc20 = token ? new Contract(token, ERC20, provider) : null;
    for (const address of addresses) {
      const entry = results.get(address)!;
      entry.native = await provider.getBalance(address).catch(() => null);
      if (erc20) entry.token = await (erc20.getFunction("balanceOf")(address) as Promise<bigint>).catch(() => null);
    }
  }
  return addresses.map((address) => results.get(address)!);
}

class ApprovedWallet extends AbstractSigner {
  readonly key: SpendingKey & { signer: ApprovedSigner };
  constructor(key: SpendingKey & { signer: ApprovedSigner }, provider: Provider) {
    super(provider);
    this.key = key;
  }
  getAddress(): Promise<string> {
    return Promise.resolve(this.key.address);
  }
  connect(provider: Provider): ApprovedWallet {
    return new ApprovedWallet(this.key, provider);
  }
  async signTransaction(request: TransactionRequest): Promise<string> {
    // ethers hands over a finished Transaction, whose fields a spread does not copy.
    const { from: _from, ...fields } = (request instanceof Transaction ? request.toJSON() : request) as TransactionLike<string>;
    const transaction = Transaction.from(fields);
    transaction.signature = compactSignature(await this.key.signer.evm(this.key.address, transaction.unsignedSerialized));
    if (transaction.from?.toLowerCase() !== this.key.address.toLowerCase()) throw new EvmError("The signature does not match the address. Nothing was sent.");
    return transaction.serialized;
  }
  signMessage(): Promise<string> {
    return Promise.reject(new EvmError("This wallet signs approved transfers only."));
  }
  signTypedData(): Promise<string> {
    return Promise.reject(new EvmError("This wallet signs approved transfers only."));
  }
}

function compactSignature(hex: string): Signature {
  return Signature.from({ r: `0x${hex.slice(0, 64)}`, s: `0x${hex.slice(64, 128)}`, yParity: hex.slice(128) === "01" ? 1 : 0 });
}

function walletFor(key: SpendingKey, provider: Provider): Wallet | ApprovedWallet {
  return key.signer ? new ApprovedWallet({ ...key, signer: key.signer }, provider) : new Wallet(key.privateKey, provider);
}

export async function signGaslessTransfer(options: { key: SpendingKey; token: string; chainId: number; to: string; value: bigint; provider: Provider; validForSeconds?: number; now?: number }): Promise<SignedAuthorization> {
  const { key, token, chainId, to, value, provider, validForSeconds = 3600, now = Date.now() } = options;
  const contract = new Contract(token, EIP3009, provider);
  const name = (await contract.getFunction("name")()) as string;
  const version = await (contract.getFunction("version")() as Promise<string>).catch(() => "2");
  const authorization = {
    from: key.address,
    to: getAddress(to),
    value,
    validAfter: 0n,
    validBefore: BigInt(Math.floor(now / 1000) + validForSeconds),
    nonce: hexlify(randomBytes(32)),
  };
  if (key.signer) {
    const approved = compactSignature(await key.signer.authorization(key.address, { name, version, to: authorization.to, value: value.toString(), validBefore: authorization.validBefore.toString(), nonce: authorization.nonce }));
    return { ...authorization, v: approved.v, r: approved.r, s: approved.s };
  }
  const signature = await new Wallet(key.privateKey).signTypedData(
    { name, version, chainId, verifyingContract: token },
    { TransferWithAuthorization: AUTHORIZATION_FIELDS },
    authorization,
  );
  const { v, r, s } = Signature.from(signature);
  return { ...authorization, v, r, s };
}

async function relay(provider: Provider, relayer: SpendingKey, token: string, signed: SignedAuthorization): Promise<{ gasLimit: bigint; send: (gas: GasOffer) => Promise<Sent> }> {
  const contract = new Contract(token, EIP3009, walletFor(relayer, provider));
  if ((await contract.getFunction("authorizationState")(signed.from, signed.nonce)) as boolean) {
    throw new EvmError("This authorisation has already been used.");
  }
  const args = [signed.from, signed.to, signed.value, signed.validAfter, signed.validBefore, signed.nonce, signed.v, signed.r, signed.s];
  const method = contract.getFunction("transferWithAuthorization");
  const gasLimit = withMargin(await method.estimateGas(...args));
  return { gasLimit, send: async (gas) => (await method(...args, { gasLimit, ...gas.fields })) as unknown as Sent };
}

export interface EvmSweepOptions {
  provider: Provider;
  chainId: number;
  keys: readonly SpendingKey[];
  destination: string;
  token?: string | null;
  asset?: string;
  amounts?: ReadonlyMap<string, bigint>;
  feeWallet?: SpendingKey | null;
  maxGasPriceWei?: bigint;
  /** Send the amount asked for or nothing, never what is left. */
  exact?: boolean;
  dryRun?: boolean;
  onProgress?: (entry: { address: string; index: number | null; phase: "gas" | "sweep" }) => void;
}

/** Answers that say the network refused it. After anything else a transaction that was being sent may be on its way. */
const REFUSALS = new Set(["INSUFFICIENT_FUNDS", "CALL_EXCEPTION", "NONCE_EXPIRED", "REPLACEMENT_UNDERPRICED", "TRANSACTION_REPLACED", "UNPREDICTABLE_GAS_LIMIT", "INVALID_ARGUMENT", "ACTION_REJECTED"]);

const CONFIRM_TIMEOUT_MS = 180_000;

interface Sent {
  hash: string;
  wait: (confirms: number, timeout: number) => Promise<unknown>;
}

async function settled(sent: Sent): Promise<{ status: "sent" | "failed"; txHash: string; confirmed: boolean; reason?: string }> {
  try {
    await sent.wait(1, CONFIRM_TIMEOUT_MS);
    return { status: "sent", txHash: sent.hash, confirmed: true };
  } catch (error) {
    if ((error as { code?: string }).code === "CALL_EXCEPTION") return { status: "failed", txHash: sent.hash, confirmed: true, reason: "The network ran it and it failed. Only the fee was spent." };
    return { status: "sent", txHash: sent.hash, confirmed: false, reason: "Sent, and not confirmed yet." };
  }
}

export async function sweepEvm(options: EvmSweepOptions): Promise<SweepEntry[]> {
  const { provider, chainId, keys, token = null, amounts, feeWallet = null, dryRun = true, onProgress = () => {} } = options;
  if (!isAddress(options.destination)) throw new EvmError("The destination is not a valid 0x address.");
  const destination = getAddress(options.destination);
  const asset = options.asset ?? (token ? "token" : "native");
  let gas = await gasOffer(provider, options.maxGasPriceWei);
  const writing = await writingFee(provider, chainId);
  const gasless = token !== null && feeWallet !== null && supportsGasless(chainId, token);
  const results: SweepEntry[] = [];
  // A check adds up what every transfer would take from the wallet that pays the fees.
  let purse = dryRun && token && feeWallet ? await provider.getBalance(feeWallet.address) : 0n;
  const takeFee = (cost: bigint): Pick<SweepEntry, "status" | "reason" | "neededAtomic"> | null => {
    purse -= cost;
    return purse < 0n ? { status: "skipped", neededAtomic: (-purse).toString(), reason: `address ${feeWallet?.index ?? 0} pays the fees and needs ${formatAtomic(-purse, 18)} more of the network's own coin` } : null;
  };

  for (const [position, key] of keys.entries()) {
    const base = { index: key.index, address: key.address, asset };
    onProgress({ address: key.address, index: key.index, phase: "sweep" });
    let begun = false;
    if (key.address.toLowerCase() === destination.toLowerCase()) {
      results.push({ ...base, status: "skipped", reason: "this is the destination address" });
      continue;
    }
    try {
      if (position > 0 && !dryRun) gas = await gasOffer(provider, options.maxGasPriceWei);
      const cap = amounts?.get(key.address);
      if (!token) {
        const balance = await provider.getBalance(key.address);
        const gasLimit = balance > 0n ? await nativeGas(provider, key.address, destination) : NATIVE_TRANSFER_GAS;
        const fee = gasLimit * gas.price + writing;
        const spendable = balance > fee ? balance - fee : 0n;
        if (options.exact && cap !== undefined && cap > spendable) throw new EvmError(`Not enough ${asset} for the amount and its fee.`);
        const sending = cap === undefined || cap > spendable ? spendable : cap;
        if (sending <= 0n) {
          results.push({ ...base, status: "skipped", reason: "balance below the cost of moving it" });
          continue;
        }
        const partial = sending < spendable;
        if (dryRun) {
          results.push({ ...base, status: "simulated", amountAtomic: sending.toString(), feeAtomic: fee.toString(), partial });
          continue;
        }
        const wallet = walletFor(key, provider);
        begun = true;
        const tx = await wallet.sendTransaction({ to: destination, value: sending, gasLimit, ...gas.fields });
        results.push({ ...base, amountAtomic: sending.toString(), partial, ...(await settled(tx)) });
        continue;
      }

      const erc20 = new Contract(token, ERC20, provider);
      const balance = (await erc20.getFunction("balanceOf")(key.address)) as bigint;
      if (options.exact && cap !== undefined && cap > balance) throw new EvmError(`Not enough ${asset}.`);
      const sending = cap === undefined || cap > balance ? balance : cap;
      if (sending <= 0n) {
        results.push({ ...base, status: "skipped", reason: "zero token balance" });
        continue;
      }
      const partial = sending < balance;

      const ready = (fee: bigint): SweepEntry => ({ ...base, status: "simulated", amountAtomic: sending.toString(), feeAtomic: fee.toString(), partial });
      if (gasless && feeWallet) {
        const relayed = dryRun && key.signer ? null : await relay(provider, feeWallet, token, await signGaslessTransfer({ key, token, chainId, to: destination, value: sending, provider }));
        if (!relayed || dryRun) {
          const fee = (relayed?.gasLimit ?? RELAY_GAS) * gas.price + writing;
          results.push({ ...ready(fee), ...takeFee(fee) });
          continue;
        }
        begun = true;
        results.push({ ...base, amountAtomic: sending.toString(), partial, ...(await settled(await relayed.send(gas))) });
        continue;
      }

      const transfer = erc20.getFunction("transfer");
      const gasLimit = withMargin(await transfer.estimateGas(destination, sending, { from: key.address }));
      const needed = gasLimit * gas.price + writing;
      const held = await provider.getBalance(key.address);
      if (held < needed) {
        if (!feeWallet) {
          results.push({ ...base, status: "skipped", reason: "no gas to pay the transfer, and no fee wallet was given", neededAtomic: (needed - held).toString() });
          continue;
        }
        onProgress({ address: key.address, index: key.index, phase: "gas" });
        if (dryRun) {
          const fee = needed + NATIVE_TRANSFER_GAS * gas.price + writing;
          results.push({ ...ready(fee), ...takeFee(fee - held) });
          continue;
        }
        const funding = await walletFor(feeWallet, provider).sendTransaction({ to: key.address, value: needed - held, ...gas.fields });
        await funding.wait(1, CONFIRM_TIMEOUT_MS);
      } else if (dryRun) {
        results.push(ready(needed));
        continue;
      }
      begun = true;
      const tx = await (erc20.connect(walletFor(key, provider)) as Contract).getFunction("transfer")(destination, sending, { gasLimit, ...gas.fields });
      results.push({ ...base, amountAtomic: sending.toString(), partial, ...(await settled(tx)) });
    } catch (error) {
      const { shortMessage, message, code } = error as { shortMessage?: string; message: string; code?: string };
      const unsure = begun && !REFUSALS.has(code ?? "") && !(error instanceof EvmError);
      results.push({ ...base, status: "failed", reason: code === "INSUFFICIENT_FUNDS" ? "This address does not have enough of the network's own coin for the fee." : shortMessage ?? message, ...(unsure ? { unsure } : {}) });
    }
  }
  return results;
}
