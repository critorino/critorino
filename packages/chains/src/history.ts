import { collapseInternal, type AddressesByNetwork, type HistoryRow, type WatchedAddress } from "@critorino/core/history-types";
import { ASSET_DECIMALS } from "@critorino/core/networks";
import { mapWithLimit } from "@critorino/core/scan";
import { esploraClient } from "./bitcoin.ts";
import { tronToHex } from "./keys.ts";
import { readTransaction, receivedIn, signaturesFor } from "./solana.ts";
import { ChainReadError, readJson, type Fetch, type NetworkConfig } from "./types.ts";

/** What one address can add to the list, newest first. */
export const PER_ADDRESS_LIMIT = 15;
const READS_AT_ONCE = 3;
const TIMEOUT_MS = 20_000;
const RETRY_MS = 1_500;
/** After this many addresses fail, the network is not asked again until the next refresh. */
const FAILURES_ALLOWED = 5;

type PartialRow = Omit<HistoryRow, "networkId" | "networkLabel" | "kind" | "explorerUrl">;
type Reader = (network: NetworkConfig, address: string, fetcher: Fetch) => Promise<PartialRow[]>;

type Json = Record<string, unknown>;

function asRecord(value: unknown): Json {
  return value && typeof value === "object" ? (value as Json) : {};
}

function asList(value: unknown): Json[] {
  return Array.isArray(value) ? value.map(asRecord) : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : typeof value === "number" ? String(value) : "";
}

function wholeNumber(value: unknown): bigint | null {
  const raw = text(value);
  return /^\d+$/.test(raw) ? BigInt(raw) : null;
}

function parseTime(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? null : parsed;
  }
  return null;
}

/** Anyone can make a token called USDT, so a token is known by its contract and never by its name. */
function tokenAt(network: NetworkConfig, contract: string): { asset: string; decimals: number } | null {
  const same = network.kind === "EVM" ? (address: string): boolean => address.toLowerCase() === contract.toLowerCase() : (address: string): boolean => address === contract;
  const asset = Object.entries(network.tokens ?? {}).find(([, address]) => same(address))?.[0];
  if (!asset) return null;
  const decimals = network.tokenDecimals?.[asset] ?? ASSET_DECIMALS[asset];
  return decimals === undefined ? null : { asset, decimals };
}

function explorerTx(network: NetworkConfig, txid: string): string | null {
  const template = network.explorer?.tx;
  return template ? template.replace("{t}", encodeURIComponent(txid)) : null;
}

async function blockscout(fetcher: Fetch, apiBase: string, address: string, resource: string): Promise<Json[]> {
  const url = `${apiBase}/api/v2/addresses/${address}/${resource}`;
  let response: Response;
  try {
    response = await fetcher(url);
  } catch (error) {
    throw new ChainReadError(`Blockscout could not be reached: ${(error as Error).message}`);
  }
  if (response.status === 404) return [];
  if (!response.ok) throw new ChainReadError(`Blockscout returned ${response.status} for ${resource}`);
  return asList(asRecord(await response.json())["items"]);
}

const evmHistory: Reader = async (network, address, fetcher) => {
  const apiBase = network.historyApi ?? "";
  const mine = address.toLowerCase();
  const native = network.nativeAssets?.[0] ?? "ETH";
  const hash = (item: Json, field: string): string => text(asRecord(item[field])["hash"]);
  // Coins sent through a contract, as smart wallets and some exchanges do, are listed apart. That list can be slow, and
  // without it the rest still counts.
  const [transfers, transactions, inner] = await Promise.all([
    blockscout(fetcher, apiBase, address, "token-transfers"),
    blockscout(fetcher, apiBase, address, "transactions"),
    network.assets?.includes(native) ? blockscout(fetcher, apiBase, address, "internal-transactions").catch(() => []) : [],
  ]);
  const row = (item: Json, txid: string, asset: string, decimals: number, value: bigint, confirmed: boolean): PartialRow => {
    const incoming = hash(item, "to").toLowerCase() === mine;
    return { txid, direction: incoming ? "in" : "out", asset, atomic: value.toString(), decimals, address, counterparty: hash(item, incoming ? "from" : "to") || null, confirmed, timestamp: parseTime(item["timestamp"]) };
  };
  // Transfers of nothing are left out: they are sent to put a lookalike address in somebody's list.
  const tokens = transfers.flatMap((item) => {
    const contract = asRecord(item["token"]);
    const token = tokenAt(network, text(contract["address_hash"]) || text(contract["address"]));
    const value = wholeNumber(asRecord(item["total"])["value"]);
    return token && value ? [row(item, text(item["transaction_hash"]), token.asset, token.decimals, value, true)] : [];
  });
  const coins = transactions.flatMap((item) => {
    const value = wholeNumber(item["value"]);
    return value && item["status"] !== "error" ? [row(item, text(item["hash"]), native, 18, value, item["status"] === "ok")] : [];
  });
  const outer = new Set(coins.map((item) => item.txid));
  const throughContracts = inner.flatMap((item) => {
    const value = wholeNumber(item["value"]);
    const txid = text(item["transaction_hash"]);
    return value && item["success"] !== false && !outer.has(txid) ? [row(item, txid, native, 18, value, true)] : [];
  });
  return [tokens, coins, throughContracts].flatMap((list) => list.slice(0, PER_ADDRESS_LIMIT));
};

function sumOwnSats(entries: Json[], address: string, pick: (entry: Json) => Json): bigint {
  let total = 0n;
  for (const entry of entries) {
    const output = pick(entry);
    if (output["scriptpubkey_address"] !== address) continue;
    total += wholeNumber(output["value"]) ?? 0n;
  }
  return total;
}

const bitcoinHistory: Reader = async (network, address, fetcher) => {
  const transactions = asList(await (await esploraClient(network.rpcUrls ?? [], fetcher).get(`/address/${address}/txs`)).json());
  return transactions.flatMap((tx) => {
    const spent = sumOwnSats(asList(tx["vin"]), address, (input) => asRecord(input["prevout"]));
    const received = sumOwnSats(asList(tx["vout"]), address, (output) => output);
    const net = received - spent;
    if (net === 0n) return [];
    const status = asRecord(tx["status"]);
    const confirmed = status["confirmed"] === true;
    return [{
      txid: text(tx["txid"]),
      direction: net > 0n ? "in" : "out",
      asset: "BTC",
      atomic: (net > 0n ? net : -net).toString(),
      decimals: 8,
      address,
      counterparty: null,
      confirmed,
      timestamp: confirmed && typeof status["block_time"] === "number" ? status["block_time"] * 1000 : null,
    }];
  });
};

const tronHistory: Reader = async (network, address, fetcher) => {
  const account = `${network.rpcUrls?.[0] ?? ""}/v1/accounts/${address}/transactions`;
  const read = async (url: string): Promise<Json[]> => asList(asRecord(await readJson(fetcher, url, "TronGrid"))["data"]);
  const contracts = Object.values(network.tokens ?? {});
  // Asked by contract, so that a pile of worthless tokens cannot push a real payment off the page.
  const transfers = (await Promise.all(contracts.map((contract) => read(`${account}/trc20?limit=20&only_confirmed=true&contract_address=${contract}`)))).flat();
  const tokens = transfers.flatMap((tx): PartialRow[] => {
    const token = tokenAt(network, text(asRecord(tx["token_info"])["address"]));
    const value = wholeNumber(tx["value"]);
    if (!token || !value) return [];
    const incoming = tx["to"] === address;
    return [{ txid: text(tx["transaction_id"]), direction: incoming ? "in" : "out", asset: token.asset, atomic: value.toString(), decimals: token.decimals, address, counterparty: text(incoming ? tx["from"] : tx["to"]) || null, confirmed: true, timestamp: parseTime(tx["block_timestamp"]) }];
  });
  const ourHex = tronToHex(address);
  const coins = (await read(`${account}?limit=20&only_confirmed=true`)).flatMap((tx): PartialRow[] => {
    const contract = asList(asRecord(tx["raw_data"])["contract"])[0] ?? {};
    if (contract["type"] !== "TransferContract" || asList(tx["ret"])[0]?.["contractRet"] !== "SUCCESS") return [];
    const value = asRecord(asRecord(contract["parameter"])["value"]);
    const amount = wholeNumber(value["amount"]);
    if (!amount) return [];
    return [{ txid: text(tx["txID"]), direction: text(value["to_address"]).toLowerCase() === ourHex ? "in" : "out", asset: "TRX", atomic: amount.toString(), decimals: 6, address, counterparty: null, confirmed: true, timestamp: parseTime(tx["block_timestamp"]) }];
  });
  return [...tokens, ...coins];
};

const solanaHistory: Reader = async (network, address, fetcher) => {
  const urls = network.rpcUrls ?? [];
  const assets: [string, string | null, number][] = [["SOL", null, 9], ...Object.entries(network.tokens ?? {}).map(([asset, mint]): [string, string | null, number] => [asset, mint, ASSET_DECIMALS[asset] ?? 6])];
  const rows: PartialRow[] = [];
  for (const signature of await signaturesFor(urls, address, PER_ADDRESS_LIMIT, fetcher)) {
    if (signature.err !== null) continue;
    const tx = await readTransaction(urls, signature.signature, fetcher);
    if (!tx) continue;
    for (const [asset, mint, decimals] of assets) {
      const delta = receivedIn(tx, address, mint);
      if (delta === 0n) continue;
      rows.push({ txid: signature.signature, direction: delta > 0n ? "in" : "out", asset, atomic: (delta > 0n ? delta : -delta).toString(), decimals, address, counterparty: null, confirmed: true, timestamp: signature.blockTime === null ? null : signature.blockTime * 1000 });
    }
  }
  return rows;
};

const READERS: Record<NetworkConfig["kind"], Reader> = {
  EVM: evmHistory,
  BITCOIN: bitcoinHistory,
  TRON: tronHistory,
  SOLANA: solanaHistory,
  // Read with the view key, in monero-watch.ts.
  MONERO: () => Promise.resolve([]),
};

/** Why nothing can be read there at all, or null. */
function missingSource(network: NetworkConfig): string | null {
  if (network.kind === "EVM") return network.historyApi ? null : `no history API is configured for ${network.label}`;
  if (network.kind === "MONERO") return null;
  return network.rpcUrls?.length ? null : `no endpoint is configured for ${network.label}`;
}

async function readNetwork(network: NetworkConfig, addresses: readonly WatchedAddress[], fetcher: Fetch, wait: (ms: number) => Promise<unknown>): Promise<{ rows: PartialRow[]; failure: string | null }> {
  const missing = missingSource(network);
  if (missing) return { rows: [], failure: missing };
  let failed = 0;
  let reason = "";
  const read = await mapWithLimit(addresses, READS_AT_ONCE, async ({ address }) => {
    if (failed >= FAILURES_ALLOWED) {
      failed += 1;
      return [];
    }
    try {
      return await READERS[network.kind](network, address, fetcher).catch(async () => {
        await wait(RETRY_MS);
        return READERS[network.kind](network, address, fetcher);
      });
    } catch (error) {
      failed += 1;
      reason ||= (error as Error).message;
      return [];
    }
  });
  const failure = !failed ? null : failed === addresses.length ? reason : `${failed} of ${addresses.length} addresses could not be read: ${reason}`;
  return { rows: read.flat(), failure };
}

export interface HistoryResult {
  rows: HistoryRow[];
  failures: string[];
  scannedAt: string;
}

/** Everything that was found. Whoever shows it decides how much of it to show. */
export async function fetchHistory({
  networks,
  targets,
  fetcher = (input, init) => fetch(input, { ...init, credentials: "omit", referrerPolicy: "no-referrer", signal: AbortSignal.timeout(TIMEOUT_MS) }),
  now = () => new Date(),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
}: {
  networks: Record<string, NetworkConfig>;
  targets: AddressesByNetwork;
  fetcher?: Fetch;
  now?: () => Date;
  wait?: (ms: number) => Promise<unknown>;
}): Promise<HistoryResult> {
  const read = await Promise.all([...targets].map(async ([networkId, addresses]) => {
    const network = networks[networkId];
    if (!network || !addresses.length) return { rows: [], failures: [] };
    const { rows, failure } = await readNetwork(network, addresses, fetcher, wait);
    return {
      rows: rows.map((row): HistoryRow => ({ ...row, networkId, networkLabel: network.label, kind: network.kind, explorerUrl: explorerTx(network, row.txid) })),
      failures: failure ? [`${networkId}: ${failure}`] : [],
    };
  }));
  return { rows: collapseInternal(read.flatMap(({ rows }) => rows)), failures: read.flatMap(({ failures }) => failures), scannedAt: now().toISOString() };
}
