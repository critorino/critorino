import type { AddressMap, NetworkId } from "./paylink.ts";

export interface IssuedLink {
  order: string;
  addresses: AddressMap;
  expiresAt: number | null;
  createdAt: number;
}

export interface Conflict {
  network: NetworkId;
  address: string;
  link: IssuedLink;
}

export const UNDATED_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

const SEPARATE_BY_REFERENCE: ReadonlySet<NetworkId> = new Set(["SOLANA"]);

export function stillOpen(link: IssuedLink, now: number): boolean {
  return link.expiresAt === null ? now - link.createdAt < UNDATED_WINDOW_MS : link.expiresAt > now;
}

export function pruneIssued(links: readonly IssuedLink[], now: number): IssuedLink[] {
  return links.filter((link) => stillOpen(link, now));
}

export function openConflicts(links: readonly IssuedLink[], addresses: AddressMap, now: number, except: string | null = null): Conflict[] {
  const conflicts: Conflict[] = [];
  for (const link of links) {
    if (link.order === except || !stillOpen(link, now)) continue;
    for (const [network, address] of Object.entries(addresses) as [NetworkId, string][]) {
      if (SEPARATE_BY_REFERENCE.has(network)) continue;
      const other = link.addresses[network];
      if (other && other.toLowerCase() === address.toLowerCase()) conflicts.push({ network, address, link });
    }
  }
  return conflicts;
}

export function normaliseIssued(raw: unknown): IssuedLink[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((entry): entry is IssuedLink =>
    Boolean(entry) && typeof entry === "object"
    && typeof (entry as IssuedLink).order === "string"
    && typeof (entry as IssuedLink).createdAt === "number"
    && ((entry as IssuedLink).expiresAt === null || typeof (entry as IssuedLink).expiresAt === "number")
    && typeof (entry as IssuedLink).addresses === "object" && (entry as IssuedLink).addresses !== null);
}
