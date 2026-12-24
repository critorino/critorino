import { PRICE_IDS } from "./networks.ts";

/* Dollar prices from public services that need no key and answer web pages. The second one knows the same coins, and is asked
   when the first does not answer, which happens to servers that share their address with many others. */

type Fetcher = (url: string) => Promise<Response>;
type Rates = Record<string, number>;

const OLDEST_MS = 15 * 60 * 1000;
const ids = [...new Set(Object.values(PRICE_IDS))];

const sound = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value > 0;

function byAsset(price: (id: string) => unknown): Rates {
  return Object.fromEntries(Object.entries(PRICE_IDS).flatMap(([asset, id]) => {
    const usd = price(id);
    return sound(usd) ? [[asset, usd]] : [];
  }));
}

async function ask(fetcher: Fetcher, url: string): Promise<Record<string, unknown>> {
  try {
    const response = await fetcher(url);
    const body: unknown = response.ok ? await response.json() : null;
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** The prices found, which may be none. A coin that one service lacks is taken from the other. */
export async function fetchRates(fetcher: Fetcher, now = Date.now()): Promise<Rates> {
  const main = await ask(fetcher, `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=usd`);
  const rates = byAsset((id) => (main[id] as { usd?: unknown } | undefined)?.usd);
  if (Object.keys(rates).length === Object.keys(PRICE_IDS).length) return rates;
  const coins = (await ask(fetcher, `https://coins.llama.fi/prices/current/${ids.map((id) => `coingecko:${id}`).join(",")}`))["coins"] as Record<string, { price?: unknown; timestamp?: unknown }> | undefined;
  const second = byAsset((id) => {
    const found = coins?.[`coingecko:${id}`];
    return found && typeof found.timestamp === "number" && now - found.timestamp * 1000 < OLDEST_MS ? found.price : null;
  });
  return { ...second, ...rates };
}
