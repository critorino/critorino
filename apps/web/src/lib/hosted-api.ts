import { solveChallenge } from "./pow.ts";
import { HOSTED_API } from "./site.ts";

const WAIT_MS = 25_000;
export const KEY_PATTERN = /^crt_(live|test)_[0-9a-f]{48}$/;
export const isLiveKey = (key: string): boolean => key.startsWith("crt_live_");

/** The API's own explanation: what happened, and what to do about it. */
export class ApiFailure extends Error {
  readonly code: string;
  readonly hint: string;
  constructor(code: string, message: string, hint = "") {
    super(message);
    this.code = code;
    this.hint = hint;
  }
  get full(): string {
    return `${this.message} ${this.hint}`.trim();
  }
}

export interface AskOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
  /** A shop's key or a customer's pass. */
  token?: string;
  /** Makes a repeated request count once. */
  retry?: string;
}

async function send(path: string, { method = "GET", body, token, retry }: AskOptions): Promise<Response> {
  const response = await fetch(`${HOSTED_API}/api/v1/${path}`, {
    method,
    credentials: "omit",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(WAIT_MS),
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(retry ? { "idempotency-key": retry } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  }).catch(() => { throw new ApiFailure("offline", "The service did not answer.", "Check your connection and try again."); });
  if (response.ok) return response;
  const { error } = (await response.json().catch(() => ({}))) as { error?: { code: string; message: string; hint: string } };
  throw new ApiFailure(error?.code ?? "unknown", error?.message ?? `The service answered ${response.status}.`, error?.hint);
}

export const ask = async <T>(path: string, options: AskOptions = {}): Promise<T> => (await send(path, options)).json() as Promise<T>;

/** One month of payments, however many parts it comes in. */
export async function paymentsFile(token: string, month: string): Promise<string> {
  let text = "";
  let cursor: string | null = "";
  while (cursor !== null) {
    const response = await send(`payments.csv?month=${month}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`, { token });
    text += await response.text();
    cursor = response.headers.get("critorino-next");
  }
  return text;
}

/** A key costs a few seconds of work instead of an account. */
export async function newKey(mode: "test" | "live", label: string): Promise<string> {
  const { challenge, difficulty } = await ask<{ challenge: string; difficulty: number }>("keys/challenge");
  const nonce = await solveChallenge(challenge, difficulty);
  const { apiKey } = await ask<{ apiKey: string }>("keys", { method: "POST", body: { mode, challenge, nonce, ...(label ? { label } : {}) } });
  return apiKey;
}
