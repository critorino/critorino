import { HOSTED_SITE } from "./services.ts";

export const LINK_HOMES = ["auto", "own", "critorino"] as const;
export type LinkHome = (typeof LINK_HOMES)[number];

export interface LinkHomeInput {
  choice: LinkHome;
  own: string | null;
  publicUrl: string | null;
  page: string;
  served: boolean;
  mainnet: boolean;
}

export interface LinkOrigin {
  origin: string;
  kind: "own" | "server" | "page" | "critorino" | "local";
  shortLinks: boolean;
}

export function isPublicOrigin(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:") return false;
  const host = url.hostname.toLowerCase();
  return host.includes(".") && !/^[\d.]+$/.test(host) && !/\.(local|localhost|internal|invalid|test|lan|home|arpa)$/.test(host);
}

const clean = (url: string): string => url.replace(/\/+$/, "");

export function linkOrigin({ choice, own, publicUrl, page, served, mainnet }: LinkHomeInput): LinkOrigin {
  if (own && choice === "own") return { origin: clean(own), kind: "own", shortLinks: served && publicUrl !== null && clean(own) === clean(publicUrl) };
  if (choice !== "critorino") {
    if (publicUrl) return { origin: clean(publicUrl), kind: "server", shortLinks: served };
    if (isPublicOrigin(page)) return { origin: clean(page), kind: "page", shortLinks: served };
  }
  if (mainnet) return { origin: HOSTED_SITE, kind: "critorino", shortLinks: false };
  return { origin: clean(page), kind: "local", shortLinks: served };
}
