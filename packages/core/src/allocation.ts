export type Strategy = "fresh" | "pool";

export class AllocationError extends Error {
  override name = "AllocationError";
}

export interface AllocationInput {
  strategy: Strategy;
  firstIndex: number;
  poolSize: number;
  usedIndices: readonly number[];
  openIndices: ReadonlySet<number>;
  fundedIndices: ReadonlySet<number> | null;
}

export function nextIndex({ strategy, firstIndex, poolSize, usedIndices, openIndices, fundedIndices }: AllocationInput): number {
  if (!Number.isSafeInteger(firstIndex) || firstIndex < 0) throw new AllocationError("The first payment address number is not valid.");
  if (strategy === "fresh") {
    let candidate = Math.max(firstIndex, ...usedIndices.map((index) => index + 1));
    while (fundedIndices?.has(candidate) || openIndices.has(candidate)) candidate += 1;
    return candidate;
  }
  if (!Number.isSafeInteger(poolSize) || poolSize < 1) throw new AllocationError("The pool needs at least one address.");
  if (fundedIndices === null) {
    throw new AllocationError("The pool skips addresses that hold funds, so it needs a balance scan first. Refresh balances, then try again.");
  }
  for (let index = firstIndex; index < firstIndex + poolSize; index += 1) {
    if (!fundedIndices.has(index) && !openIndices.has(index)) return index;
  }
  throw new AllocationError(`All ${poolSize} pool addresses hold funds or have an open request. Move funds out, wait for requests to close, or enlarge the pool.`);
}
