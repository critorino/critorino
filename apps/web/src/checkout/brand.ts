import { brandDigest, readMark, type Brand } from "@critorino/core/brand";
import type { PaymentPayload } from "@critorino/core/paylink";

import { wearBrand } from "../lib/brand.ts";
import { byId } from "../lib/dom.ts";
import { fetchJson, HOSTED_API } from "../lib/site.ts";

const WAIT_MS = 4_000;

/** The seller's own look. The payment never waits for it, and works the same without it. */
export async function showBrand(payload: PaymentPayload): Promise<void> {
  if (!HOSTED_API || !readMark(payload.b)) return;
  const place = byId("brand");
  place.style.visibility = "hidden";
  try {
    const query = new URLSearchParams({ mark: payload.b!, link: brandDigest(payload) });
    wearBrand(await fetchJson<Brand>(`${HOSTED_API}/api/v1/brand?${query}`, { credentials: "omit", referrerPolicy: "no-referrer" }, WAIT_MS));
  } catch {
    // The usual look stays.
  } finally {
    place.style.visibility = "";
  }
}
