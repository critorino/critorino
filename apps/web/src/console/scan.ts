import { esploraClient, fetchUtxos } from "@critorino/chains/bitcoin";
import { openEvm, readEvmBalances } from "@critorino/chains/evm";
import { deriveAddresses, type DerivedAddress } from "@critorino/chains/keys";
import { moneroAddressAt } from "@critorino/chains/monero";
import { readSolanaBalances } from "@critorino/chains/solana";
import { accountStatus, tokenBalance, tronClient } from "@critorino/chains/tron";
import { decimalsFor, type Network } from "@critorino/core/networks";
import { mapWithLimit } from "@critorino/core/scan";

import type { AddressBalance, ScanResult, VaultSettings, WatchKeys } from "./storage.ts";

const NETWORK_DEADLINE_MS = 90_000;

export function watches(keys: WatchKeys, network: Network): boolean {
  if (network.kind === "SOLANA") return Boolean(keys.solAddresses?.length);
  if (network.kind === "MONERO") return Boolean(keys.monero);
  return Boolean(network.kind === "BITCOIN" ? keys.btcXpub : network.kind === "TRON" ? keys.tronXpub : keys.evmXpub);
}

export function addressesFor(keys: WatchKeys, network: Network, start: number, count: number): DerivedAddress[] {
  if (network.kind === "SOLANA") {
    return (keys.solAddresses ?? []).slice(start, start + count).map((address, offset) => ({ index: start + offset, address }));
  }
  if (network.kind === "MONERO") {
    const { monero } = keys;
    return monero ? Array.from({ length: count }, (_, offset) => ({ index: start + offset, address: moneroAddressAt(monero, start + offset, true) })) : [];
  }
  const key = network.kind === "BITCOIN" ? keys.btcXpub : network.kind === "TRON" ? keys.tronXpub : keys.evmXpub;
  return key ? deriveAddresses(network.kind, key, start, count) : [];
}

async function retry<T>(work: () => Promise<T>, attempts = 3): Promise<T | null> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      return await work();
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
    }
  }
  return null;
}

async function readWindow(network: Network, entries: DerivedAddress[]): Promise<AddressBalance[]> {
  const blank = (entry: DerivedAddress): AddressBalance => ({ network: network.id, index: entry.index, address: entry.address, assets: {} });
  const rows = entries.map(blank);

  if (network.kind === "EVM") {
    const provider = network.chainId === null ? null : await openEvm(network.rpcUrls, network.chainId).catch(() => null);
    if (!provider) return rows.map((row) => ({ ...row, assets: Object.fromEntries([...network.nativeAssets, ...Object.keys(network.tokens)].map((asset) => [asset, null])) }));
    const addresses = entries.map((entry) => entry.address);
    const native = network.nativeAssets[0] ?? "ETH";
    const nativeRead = await retry(() => readEvmBalances(provider, addresses, null));
    rows.forEach((row, position) => { row.assets[native] = nativeRead?.[position]?.native?.toString() ?? null; });
    for (const [asset, contract] of Object.entries(network.tokens)) {
      const tokenRead = await retry(() => readEvmBalances(provider, addresses, contract));
      rows.forEach((row, position) => { row.assets[asset] = tokenRead?.[position]?.token?.toString() ?? null; });
    }
    return rows;
  }

  if (network.kind === "BITCOIN") {
    const client = esploraClient(network.rpcUrls);
    await mapWithLimit(rows, 3, async (row) => {
      const utxos = await retry(() => fetchUtxos(client, row.address));
      row.assets["BTC"] = utxos ? utxos.reduce((sum, utxo) => sum + utxo.value, 0n).toString() : null;
    });
    return rows;
  }

  if (network.kind === "SOLANA") {
    await mapWithLimit(rows, 2, async (row) => {
      const read = await retry(() => readSolanaBalances(network.rpcUrls, row.address, network.tokens));
      for (const asset of [...network.nativeAssets, ...Object.keys(network.tokens)]) row.assets[asset] = read?.[asset]?.toString() ?? null;
    });
    return rows;
  }

  const client = tronClient(network.rpcUrls);
  await mapWithLimit(rows, 4, async (row) => {
    const status = await retry(() => accountStatus(client, row.address));
    row.assets["TRX"] = status ? status.balanceSun.toString() : null;
    for (const [asset, contract] of Object.entries(network.tokens)) {
      const held = status && !status.activated ? 0n : await retry(() => tokenBalance(client, contract, row.address));
      row.assets[asset] = held === null ? null : held.toString();
    }
  });
  return rows;
}

export function isFunded(row: AddressBalance): boolean {
  return Object.values(row.assets).some((value) => value !== null && BigInt(value) > 0n);
}

export function isUnread(row: AddressBalance): boolean {
  return Object.values(row.assets).some((value) => value === null);
}

export interface ScanOptions {
  keys: WatchKeys;
  networks: readonly Network[];
  settings: VaultSettings;
  alwaysInclude: readonly number[];
  onProgress?: (network: Network, scanned: number) => void;
}

export async function scanBalances({ keys, networks, settings, alwaysInclude, onProgress = () => {} }: ScanOptions): Promise<ScanResult> {
  const rows: AddressBalance[] = [];
  const depth: Record<string, number> = {};
  const failures: string[] = [];
  const window = Math.max(1, settings.gapLimit);

  for (const network of networks) {
    if (network.receiveOnly || !watches(keys, network)) continue;
    const deadline = Date.now() + NETWORK_DEADLINE_MS;
    const seen = new Set<number>();
    let cursor = 0;
    let gap = 0;
    try {
      while (cursor < settings.maxDepth && gap < window) {
        if (Date.now() > deadline) {
          failures.push(`${network.label}: stopped after 90 s at ${cursor} addresses. The endpoints are slow or limiting requests.`);
          break;
        }
        const count = Math.min(window, settings.maxDepth - cursor);
        const batch = addressesFor(keys, network, cursor, count);
        if (!batch.length) break;
        const found = await readWindow(network, batch);
        for (const row of found) {
          rows.push(row);
          seen.add(row.index);
          gap = isFunded(row) ? 0 : gap + 1;
        }
        cursor += count;
        onProgress(network, cursor);
      }
      const missing = alwaysInclude.filter((index) => !seen.has(index));
      if (missing.length) {
        const extra = missing.flatMap((index) => addressesFor(keys, network, index, 1));
        rows.push(...(await readWindow(network, extra)));
      }
    } catch (error) {
      failures.push(`${network.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
    depth[network.id] = cursor;
    const unread = rows.filter((row) => row.network === network.id && isUnread(row)).length;
    if (unread) failures.push(`${network.label}: ${unread} address${unread === 1 ? "" : "es"} could not be read. Their balances show as unknown.`);
  }
  return { at: Date.now(), rows, depth, failures };
}

export interface Holding {
  asset: string;
  network: Network;
  atomic: bigint;
  decimals: number;
  unknown: number;
}

export function holdings(scan: ScanResult, networks: readonly Network[]): Holding[] {
  const totals = new Map<string, Holding>();
  for (const row of scan.rows) {
    const network = networks.find((entry) => entry.id === row.network);
    if (!network) continue;
    for (const [asset, value] of Object.entries(row.assets)) {
      const key = `${network.id}:${asset}`;
      const entry = totals.get(key) ?? { asset, network, atomic: 0n, decimals: decimalsFor(network, asset), unknown: 0 };
      if (value === null) entry.unknown += 1;
      else entry.atomic += BigInt(value);
      totals.set(key, entry);
    }
  }
  return [...totals.values()].filter((entry) => entry.atomic > 0n || entry.unknown > 0);
}
