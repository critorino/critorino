import type { Network } from "@critorino/core/networks";

export class WalletError extends Error {
  override name = "WalletError";
  readonly values: Record<string, string>;

  constructor(message: string, values: Record<string, string> = {}) {
    super(message);
    this.values = values;
  }
}

export interface Eip1193 {
  request(args: { method: string; params?: unknown[] | Record<string, unknown> }): Promise<unknown>;
}

export interface DetectedWallet {
  id: string;
  name: string;
  icon: string | null;
  kind: "evm" | "tron" | "unisat" | "bitcoin";
  provider?: Eip1193;
}

interface TronWeb {
  defaultAddress?: { base58?: string };
  fullNode: { host: string };
  transactionBuilder: { sendTrx(to: string, amount: number, from: string): Promise<unknown> };
  trx: { sign(tx: unknown): Promise<unknown>; sendRawTransaction(tx: unknown): Promise<{ txid?: string; transaction?: { txID?: string } }> };
  contract(): { at(address: string): Promise<TronContract> };
}

interface TronContract {
  balanceOf(owner: string): { call(): Promise<{ toString(): string }> };
  transfer(to: string, amount: string): { send(options: { feeLimit: number }): Promise<string> };
}

interface Unisat {
  requestAccounts(): Promise<string[]>;
  getChain?(): Promise<{ enum?: string }>;
  getNetwork?(): Promise<string>;
  sendBitcoin(to: string, satoshis: number): Promise<string>;
}

interface WalletWindow {
  ethereum?: Eip1193;
  tronLink?: { request?(args: { method: string }): Promise<unknown>; tronWeb?: TronWeb };
  tronWeb?: TronWeb;
  unisat?: Unisat;
  BitcoinProvider?: unknown;
  XverseProviders?: unknown;
  LeatherProvider?: unknown;
  btc_providers?: unknown[];
}

const host = window as unknown as WalletWindow;
const TRON_FEE_LIMIT_SUN = 100_000_000;

export function watchEvmWallets(onChange: (wallets: DetectedWallet[]) => void): void {
  const found = new Map<string, DetectedWallet>();
  window.addEventListener("eip6963:announceProvider", (event) => {
    const detail = (event as CustomEvent<{ info: { uuid: string; name: string; icon?: string }; provider: Eip1193 }>).detail;
    if (!detail?.info?.uuid || found.has(detail.info.uuid)) return;
    const icon = typeof detail.info.icon === "string" && detail.info.icon.startsWith("data:image/") ? detail.info.icon : null;
    found.set(detail.info.uuid, { id: detail.info.uuid, name: detail.info.name, icon, kind: "evm", provider: detail.provider });
    onChange([...found.values()]);
  });
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  window.setTimeout(() => {
    if (!found.size && host.ethereum) onChange([{ id: "injected", name: "Browser wallet", icon: null, kind: "evm", provider: host.ethereum }]);
  }, 600);
}

function tronWeb(): TronWeb | null {
  return host.tronLink?.tronWeb ?? (host.tronWeb?.defaultAddress ? host.tronWeb : null) ?? null;
}

export function railWallets(network: Network, evm: DetectedWallet[]): DetectedWallet[] {
  if (network.kind === "TRON") return tronWeb() || host.tronLink ? [{ id: "tronlink", name: "TronLink", icon: null, kind: "tron" }] : [];
  if (network.kind === "SOLANA") return [];
  if (network.kind === "BITCOIN") {
    if (host.unisat?.requestAccounts) return [{ id: "unisat", name: "UniSat", icon: null, kind: "unisat" }];
    const any = host.BitcoinProvider || host.XverseProviders || host.LeatherProvider || (Array.isArray(host.btc_providers) && host.btc_providers.length);
    return any ? [{ id: "bitcoin", name: "Bitcoin wallet", icon: null, kind: "bitcoin" }] : [];
  }
  return evm;
}

export interface PaymentOrder {
  network: Network;
  mainnet: boolean;
  to: string;
  atomic: bigint;
  token: string | null;
}

const hex = (value: bigint): string => `0x${value.toString(16)}`;
const word = (value: string): string => value.replace(/^0x/, "").toLowerCase().padStart(64, "0");

async function ensureChain(provider: Eip1193, network: Network): Promise<void> {
  if (network.chainId === null) throw new WalletError("This network has no chain id.");
  const target = hex(BigInt(network.chainId));
  if ((await provider.request({ method: "eth_chainId" })) === target) return;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: target }] });
  } catch (error) {
    if ((error as { code?: number }).code !== 4902) throw new WalletError("Your wallet is on the wrong network. Switch it to {network} and try again.", { network: network.label });
    const explorer = network.explorer ? new URL(network.explorer.address.replace("{a}", "")).origin : null;
    try {
      await provider.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId: target,
          chainName: network.label,
          nativeCurrency: { name: network.nativeAssets[0], symbol: network.nativeAssets[0], decimals: 18 },
          rpcUrls: network.rpcUrls,
          ...(explorer ? { blockExplorerUrls: [explorer] } : {}),
        }],
      });
    } catch {
      throw new WalletError("{network} is not set up in your wallet, and adding it was declined.", { network: network.label });
    }
  }
  if ((await provider.request({ method: "eth_chainId" })) !== target) throw new WalletError("Your wallet is still not on {network}.", { network: network.label });
}

export async function connectEvm(wallet: DetectedWallet): Promise<string> {
  const accounts = (await wallet.provider?.request({ method: "eth_requestAccounts" })) as string[] | undefined;
  const account = accounts?.[0];
  if (!account) throw new WalletError("The wallet returned no account.");
  return account;
}

export async function payEvm(wallet: DetectedWallet, account: string, order: PaymentOrder): Promise<string> {
  const provider = wallet.provider;
  if (!provider) throw new WalletError("The wallet is no longer available.");
  await ensureChain(provider, order.network);
  const native = BigInt((await provider.request({ method: "eth_getBalance", params: [account, "latest"] })) as string);
  if (!order.token) {
    if (native < order.atomic) throw new WalletError("Not enough {coin} in this wallet to cover the payment plus the network fee.", { coin: order.network.nativeAssets[0] ?? "" });
    return (await provider.request({ method: "eth_sendTransaction", params: [{ from: account, to: order.to, value: hex(order.atomic) }] })) as string;
  }
  const held = BigInt((await provider.request({ method: "eth_call", params: [{ to: order.token, data: `0x70a08231${word(account)}` }, "latest"] })) as string);
  if (held < order.atomic) throw new WalletError("This wallet holds less than the amount due on {network}.", { network: order.network.label });
  if (native === 0n) throw new WalletError("This wallet has no {coin} on {network} to pay the network fee.", { coin: order.network.nativeAssets[0] ?? "", network: order.network.label });
  const data = `0xa9059cbb${word(order.to)}${word(order.atomic.toString(16))}`;
  return (await provider.request({ method: "eth_sendTransaction", params: [{ from: account, to: order.token, data }] })) as string;
}

function assertTronNetwork(web: TronWeb, network: Network): void {
  const expected = network.rpcUrls[0] ? new URL(network.rpcUrls[0]).host : null;
  const actual = new URL(web.fullNode.host).host;
  if (expected && expected !== actual) {
    throw new WalletError("Your TRON wallet is on a different network. Switch TronLink to {network}, then try again.", { network: network.label });
  }
}

export async function connectTron(network: Network): Promise<string> {
  await host.tronLink?.request?.({ method: "tron_requestAccounts" });
  const web = tronWeb();
  const account = web?.defaultAddress?.base58;
  if (!web || !account) throw new WalletError("Unlock your TRON wallet and try again.");
  assertTronNetwork(web, network);
  return account;
}

export async function payTron(account: string, order: PaymentOrder): Promise<string> {
  const web = tronWeb();
  if (!web) throw new WalletError("TronLink is no longer available.");
  assertTronNetwork(web, order.network);
  if (!order.token) {
    const tx = await web.transactionBuilder.sendTrx(order.to, Number(order.atomic), account);
    const sent = await web.trx.sendRawTransaction(await web.trx.sign(tx));
    const id = sent.txid ?? sent.transaction?.txID;
    if (!id) throw new WalletError("The wallet did not return a transaction id.");
    return id;
  }
  const contract = await web.contract().at(order.token);
  const held = BigInt((await contract.balanceOf(account).call()).toString());
  if (held < order.atomic) throw new WalletError("This wallet holds less than the amount due on TRON.");
  return contract.transfer(order.to, order.atomic.toString()).send({ feeLimit: TRON_FEE_LIMIT_SUN });
}

const USER_REJECTIONS = new Set([4001, -32000]);

function bitcoinError(error: unknown): WalletError {
  if (error instanceof WalletError) return error;
  const shaped = error as { code?: number; message?: string; error?: { code?: number; message?: string } };
  if (USER_REJECTIONS.has(shaped.code ?? shaped.error?.code ?? 0)) return new WalletError("You cancelled the request in your wallet.");
  return new WalletError(shaped.error?.message ?? shaped.message ?? "The Bitcoin wallet could not complete this request.");
}

async function assertUnisatNetwork(unisat: Unisat, order: PaymentOrder): Promise<void> {
  const name = (await unisat.getChain?.())?.enum ?? (await unisat.getNetwork?.()) ?? "";
  const onMainnet = /MAINNET|^livenet$/i.test(name);
  if (order.mainnet !== onMainnet || (!order.mainnet && !/TESTNET4/i.test(name))) {
    throw new WalletError("Your Bitcoin wallet is on a different network. Switch UniSat to {network} and try again.", { network: order.network.label });
  }
}

export async function payBitcoin(wallet: DetectedWallet, order: PaymentOrder): Promise<string> {
  if (order.atomic > BigInt(Number.MAX_SAFE_INTEGER)) throw new WalletError("This amount is too large for a browser wallet.");
  try {
    if (wallet.kind === "unisat" && host.unisat) {
      await host.unisat.requestAccounts();
      await assertUnisatNetwork(host.unisat, order);
      return await host.unisat.sendBitcoin(order.to, Number(order.atomic));
    }
    const { AddressPurpose, request } = await import("@sats-connect/core");
    const connected = await request("wallet_connect", { addresses: [AddressPurpose.Payment], message: "Connect to complete your payment" });
    if (connected.status !== "success") throw connected.error;
    const current = await request("wallet_getNetwork", null);
    if (current.status === "success" && current.result.bitcoin.name !== (order.mainnet ? "Mainnet" : "Testnet4")) {
      throw new WalletError("Your Bitcoin wallet is on a different network. Switch it to {network} and try again.", { network: order.network.label });
    }
    const sent = await request("sendTransfer", { recipients: [{ address: order.to, amount: Number(order.atomic) }] });
    if (sent.status !== "success") throw sent.error;
    return sent.result.txid;
  } catch (error) {
    throw bitcoinError(error);
  }
}
