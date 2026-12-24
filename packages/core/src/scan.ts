export const MAX_POOL_SIZE = 4000;
export function poolSizeProblem(size: unknown): string | null {
  const requested = Number(size);
  if (!Number.isSafeInteger(requested) || requested < 1) return "Enter how many addresses to scan.";
  if (requested > MAX_POOL_SIZE) {
    return `${requested.toLocaleString("en-US")} is past what this browser can cache. `
      + `The limit is ${MAX_POOL_SIZE.toLocaleString("en-US")} per chain. `
      + "Use gap-limit scanning instead: it covers any index range without a ceiling.";
  }
  return null;
}

export async function mapWithLimit<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (cursor < items.length) {
      const index = cursor;
      cursor += 1;
      results[index] = await worker(items[index] as T, index);
    }
  });
  await Promise.all(runners);
  return results;
}
