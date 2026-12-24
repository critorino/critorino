import { moneroAddressAt } from "@critorino/chains/monero";
import { followMonero, isUsable, type MoneroReceived } from "@critorino/chains/monero-watch";
import { formatAtomic } from "@critorino/core/amounts";
import type { HistoryRow } from "@critorino/core/history-types";
import type { Invoice } from "@critorino/core/invoices";
import { explorerLink, type Network } from "@critorino/core/networks";

import type { VaultData } from "./storage.ts";

/* Monero payments of the wallet's own requests. The view key finds them on this device; the nodes only send blocks. */

const LATE_MS = 24 * 3_600_000;
const UNDATED_MS = 3 * 24 * 3_600_000;
/** A block's time is set by whoever made it, and may be a little before the request it pays. */
const CLOCKS_MS = 15 * 60_000;
const DECIMALS = 12;
/** Eight hours of blocks, about a minute of reading. After each part it is saved, so closing the page loses little. */
const BLOCKS_KEPT = 240;

/** Transactions waiting for a block that were already looked at. Forgotten with the page, and then read again. */
const known = new Set<string>();

const mayStillBePaid = (invoice: Invoice, now: number): boolean =>
  Boolean(invoice.addresses["MONERO"]) && (!invoice.coin || invoice.coin === "XMR") && now < (invoice.expiresAt ?? invoice.createdAt + UNDATED_MS) + LATE_MS;

export interface MoneroReading {
  rows: HistoryRow[];
  failures: string[];
  /** Worth knowing, with nothing wrong in the reading. */
  notes: string[];
}

export async function readMonero(network: Network, data: VaultData, paid: (invoice: Invoice) => boolean, onProgress: (blocks: number) => void, keep: () => void): Promise<MoneroReading> {
  const watch = data.keys?.monero;
  if (!watch) return { rows: [], failures: [], notes: [] };
  const now = Date.now();
  const failures: string[] = [];
  const requests = data.invoices.filter((invoice) => mayStillBePaid(invoice, now) && !paid(invoice)).map(({ index, createdAt }) => ({ index, createdAt }));
  if (requests.length) {
    try {
      do {
        data.monero = await followMonero({ nodes: { urls: network.rpcUrls }, watch, requests, before: data.monero, known, now, most: BLOCKS_KEPT, onProgress });
        keep();
      } while (data.monero.left > 0);
    } catch (error) {
      failures.push(`${network.label}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  const payments = data.monero?.payments ?? [];
  const notes = payments.filter((entry) => !isUsable(entry)).map((payment) => `${formatAtomic(BigInt(payment.amount), DECIMALS)} XMR came to address ${payment.index} locked by its sender, so it is not counted as paid.`);
  const old = data.invoices.filter((invoice) => invoice.addresses["MONERO"] && invoice.expiresAt === null && now - invoice.createdAt >= UNDATED_MS + LATE_MS && !paid(invoice)).length;
  if (old) notes.push(`${old === 1 ? "One request with no deadline is" : `${old} requests with no deadline are`} too old to look for in Monero from here. Your Monero wallet shows if ${old === 1 ? "it was" : "they were"} paid.`);
  return { rows: payments.filter(isUsable).map((payment) => row(network, data, payment)), failures, notes };
}

function row(network: Network, data: VaultData, payment: MoneroReceived): HistoryRow {
  const request = data.invoices.find(({ index, createdAt }) => index === payment.index && createdAt > payment.at && createdAt - payment.at < CLOCKS_MS);
  return {
    txid: payment.id, direction: "in", asset: "XMR", atomic: payment.amount, decimals: DECIMALS,
    address: moneroAddressAt(data.keys!.monero!, payment.index, true), counterparty: null,
    confirmed: payment.height !== null, timestamp: payment.height === null ? null : request?.createdAt ?? payment.at,
    networkId: network.id, networkLabel: network.label, kind: network.kind, explorerUrl: explorerLink(network, "tx", payment.id),
  };
}
