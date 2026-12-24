import type { ApprovedSigner } from "@critorino/chains/signer";

interface Bridge {
  approve(id: string, request: string): void;
  wallet(id: string, request: string): void;
  sign(request: string): string;
  keys(id: string, request: string): void;
  savedKeys(): string;
  forgetKeys(): void;
  close(): void;
  copy(text: string): void;
  save(name: string, type: string, base64: string): void;
  watch(list: string): void;
}

/** The Windows app: only the part that waits for payments while its window is closed. */
interface DesktopBridge {
  watch(list: string): void;
}

declare global {
  interface Window {
    CritorinoDesktop?: DesktopBridge;
    CritorinoNative?: Bridge;
    critorinoNative?: (id: string, answer: string) => void;
  }
}

export interface TransferApproval {
  purpose: "transfer" | "fees";
  network: string;
  asset: string;
  to: string;
  from: { index: number; address: string }[];
  amount: string | null;
  maxFee: string;
  feeWallet: { index: number; address: string; maxEach: string } | null;
  /** What it is worth, for the daily limit of a saved key. Null when no price could be read. */
  usd: string | null;
  /** The money leaves an address of another wallet, whose private key the phone asks for. */
  outside?: boolean;
  /** Several people at once. Then `to` and `amount` are not used. */
  payouts?: { to: string; amount: string; name: string }[];
}

export interface NativeKeys {
  mainnet: boolean;
  evmXpub: string;
  tronXpub: string;
  btcXpub: string;
  solAddresses: string[];
  monero?: { view: string; spend: string };
}

export class NotApproved extends Error {
  override name = "NotApproved";
}

const waiting = new Map<string, (answer: Record<string, unknown>) => void>();
let counter = 0;

export const native = (): Bridge | null => window.CritorinoNative ?? null;

/** Whoever can wait for a payment while nobody is looking: the phone or the Windows app. */
export const watcher = (): DesktopBridge | null => window.CritorinoNative ?? window.CritorinoDesktop ?? null;

function read(text: string): Record<string, unknown> {
  const answer = JSON.parse(text) as Record<string, unknown>;
  if (answer["cancelled"]) throw new NotApproved("Not approved. Nothing was sent.");
  if (typeof answer["error"] === "string") throw new Error(answer["error"]);
  return answer;
}

function ask(start: (bridge: Bridge, id: string) => void): Promise<Record<string, unknown>> {
  const bridge = native();
  if (!bridge) return Promise.reject(new Error("This only works in the Critorino app."));
  window.critorinoNative ??= (id, answer) => {
    const done = waiting.get(id);
    waiting.delete(id);
    done?.(JSON.parse(answer) as Record<string, unknown>);
  };
  counter += 1;
  const id = `n${counter}`;
  return new Promise<Record<string, unknown>>((resolve) => {
    waiting.set(id, resolve);
    start(bridge, id);
  }).then((answer) => read(JSON.stringify(answer)));
}

export async function nativeWallet(request: { action: "create" | "connect" | "solana"; mainnet: boolean; solanaCount: number }): Promise<NativeKeys> {
  return (await ask((bridge, id) => bridge.wallet(id, JSON.stringify(request)))) as unknown as NativeKeys;
}

/** Shows the 25 Monero words on the phone's own screen. They never reach this page. */
export async function nativeMoneroSeed(spend: string): Promise<void> {
  await ask((bridge, id) => bridge.wallet(id, JSON.stringify({ action: "moneroSeed", mainnet: true, solanaCount: 0, spend })));
}

export async function approveTransfer(request: TransferApproval & { mainnet: boolean }): Promise<void> {
  await ask((bridge, id) => bridge.approve(id, JSON.stringify(request)));
}

export async function saveKeysOnPhone(request: { mainnet: boolean; families: { kind: string; first: string; label: string }[] }): Promise<void> {
  await ask((bridge, id) => bridge.keys(id, JSON.stringify(request)));
}

export function nativeSavedKeys(): { possible: boolean; lock: string; families: string[]; mainnet: boolean; limit: number; left: number } {
  return { possible: false, lock: "screen lock", families: [], mainnet: true, limit: 0, left: 0, ...(JSON.parse(native()?.savedKeys() ?? "{}") as object) };
}

const hex = (bytes: Uint8Array): string => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

function signed(request: object): Record<string, unknown> {
  const bridge = native();
  if (!bridge) throw new Error("This only works in the Critorino app.");
  return read(bridge.sign(JSON.stringify(request)));
}

export const nativeSigner: ApprovedSigner = {
  evm: async (address, unsigned) => String(signed({ op: "evm", address, unsigned })["signature"]),
  authorization: async (address, message) => String(signed({ op: "authorization", address, message })["signature"]),
  tron: async (address, raw) => String(signed({ op: "tron", address, raw })["signature"]),
  solana: async (address, message) => Uint8Array.from(String(signed({ op: "solana", address, message: hex(message) })["signature"]).match(/../g) ?? [], (pair) => Number.parseInt(pair, 16)),
  bitcoin: async (spend) => signed({ op: "bitcoin", ...spend }) as unknown as { hex: string; txid: string; vsize: number },
};
