export class ServiceError extends Error {
  override name = "ServiceError";
  readonly status: number;
  constructor(message: string, status = 0) {
    super(message);
    this.status = status;
  }
}

export async function callService<T>(url: string, init: RequestInit = {}, silence = "The service did not answer. Try again."): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { ...init, credentials: "omit", referrerPolicy: "no-referrer", signal: init.signal ?? AbortSignal.timeout(15_000) });
  } catch {
    throw new ServiceError(silence);
  }
  const body = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new ServiceError(body.error || `The service answered ${response.status}.`, response.status);
  return body;
}

/** The exchange service asks for it with each order. */
export const timeZone = (): string => new Intl.DateTimeFormat().resolvedOptions().timeZone;
