import { createHmac, timingSafeEqual } from "node:crypto";

/** Everything this store says to Critorino. It runs on your server only: the key must never reach a browser. */
export type Status = "pending" | "detected" | "paid" | "overpaid" | "underpaid" | "expired" | "late" | "cancelled";

export interface Payment {
  readonly id: string;
  readonly reference: string;
  readonly status: Status;
  readonly amount: string;
  readonly description: string | null;
  readonly checkoutUrl: string | null;
  readonly metadata: Record<string, string> | null;
}

export interface Notice {
  readonly id: string;
  readonly type: string;
  readonly data: { readonly payment?: Payment };
}

const env = (name: string): string => process.env[name]?.trim() ?? "";
const api = (): string => `${env("CRITORINO_API") || "https://api.critorino.com"}/api/v1`;

export const isPractice = (): boolean => env("CRITORINO_KEY").startsWith("crt_test_");
export const takesCards = (): boolean => ["seller", "customer"].includes(env("CARDS")) && Boolean(env("WALLET_EVM")) && !isPractice();

async function ask<T>(path: string, send?: { body: object; once?: string }): Promise<T> {
  const response = await fetch(`${api()}/${path}`, {
    method: send ? "POST" : "GET",
    headers: { authorization: `Bearer ${env("CRITORINO_KEY")}`, "content-type": "application/json", ...(send?.once ? { "idempotency-key": send.once } : {}) },
    ...(send ? { body: JSON.stringify(send.body) } : {}),
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  const said = (await response.json()) as T & { error?: { message: string; hint?: string } };
  if (!response.ok) throw new Error(`Critorino: ${said.error?.message ?? response.status} ${said.error?.hint ?? ""}`);
  return said;
}

/** The coins of each wallet. With one address, a network serves one customer at a time; Solana has no such limit. */
function accepted(): { network: string; coin: string; address: string }[] {
  const wallets: [string, [string, string][]][] = [
    ["WALLET_EVM", [["BASE", "USDC"], ["POLYGON", "USDC"], ["ETHEREUM", "ETH"]]],
    ["WALLET_SOLANA", [["SOLANA", "USDC"], ["SOLANA", "SOL"]]],
    ["WALLET_BITCOIN", [["BITCOIN", "BTC"]]],
  ];
  return wallets.flatMap(([name, rails]) => (env(name) ? rails.map(([network, coin]) => ({ network, coin, address: env(name) })) : []));
}

/** Starts the payment of an order. Sending the same order again gives the same payment, never a second one. */
export function startPayment(order: { reference: string; amount: string; label: string; description: string; product: string; returnUrl: string }): Promise<Payment> {
  const { product, ...rest } = order;
  return ask<Payment>("payments", {
    once: order.reference,
    body: { ...rest, metadata: { product }, accept: accepted(), expiresInMinutes: 60, skipUnavailable: true, ...(takesCards() ? { card: env("CARDS") } : {}) },
  });
}

export async function findPayment(reference: string): Promise<Payment | null> {
  const { data } = await ask<{ data: Payment[] }>(`payments?limit=1&reference=${encodeURIComponent(reference)}`);
  return data[0] ?? null;
}

/** With a practice key, this plays the customer. A live key is refused. */
export const pretendPaid = (id: string): Promise<unknown> => ask(`payments/${id}/simulate`, { body: { as: "paid" } });

/** The notice, or nothing unless Critorino signed it in the last five minutes. `body` is the text exactly as it came. */
export function readNotice(header: string | null, body: string): Notice | null {
  const secret = env("CRITORINO_WEBHOOK_SECRET");
  const [, time = "", proof = ""] = /^t=(\d+),v1=([0-9a-f]{64})$/.exec(header ?? "") ?? [];
  if (!secret || !proof || Math.abs(Date.now() / 1000 - Number(time)) > 300) return null;
  const real = createHmac("sha256", secret).update(`${time}.${body}`).digest();
  return timingSafeEqual(Buffer.from(proof, "hex"), real) ? (JSON.parse(body) as Notice) : null;
}
