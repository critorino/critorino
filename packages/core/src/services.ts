export const HOSTED_SITE = "https://critorino.com";
/** Sends payments on a later day for people with a license; see docs/api/HOSTED.md. */
export const HOSTED_API = "https://api.critorino.com";
export const HOSTED_CARD_API = "https://card.critorino.com";
export const HOSTED_SWAP_API = "https://swap.critorino.com";
export const HOSTED_RAMP_API = "https://ramp.critorino.com";

/** Where a customer gets help with a payment our service handled; null when someone else runs that service. */
export function helpLink(api: string, hosted: string, topic: "conversion" | "card" | "buy", reference: string, spanish: boolean): string | null {
  return api === hosted ? `${HOSTED_SITE}${spanish ? "/es" : ""}/support#${new URLSearchParams({ topic, reference })}` : null;
}

/** Encrypted, or on this same computer for testing. */
export const isSafeAddress = (url: string): boolean => /^(https:\/\/|http:\/\/(localhost|127\.0\.0\.1)(:|\/|$))/.test(url);

export function serviceSetting(raw: string | null | undefined, hosted: string): string | null {
  const value = raw?.trim();
  if (!value) return hosted;
  if (value.toLowerCase() === "off") return null;
  return isSafeAddress(value) ? value.replace(/\/+$/, "") : null;
}

export function servedService(raw: unknown): string | null {
  return typeof raw === "string" && isSafeAddress(raw) ? raw.replace(/\/+$/, "") : null;
}
