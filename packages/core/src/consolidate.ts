export interface Holding {
  raw: bigint;
}

export type Allocation<T extends Holding> = T & { sendAtomic: bigint };

export class InsufficientBalanceError extends Error {
  override name = "InsufficientBalanceError";
  readonly requiredAtomic: bigint;
  readonly availableAtomic: bigint;
  constructor(requiredAtomic: bigint, availableAtomic: bigint) {
    super("insufficient-balance");
    this.requiredAtomic = requiredAtomic;
    this.availableAtomic = availableAtomic;
  }
}

export function selectForConsolidation<T extends Holding>(holdings: readonly T[], targetAtomic: bigint): { selected: Allocation<T>[]; total: bigint; available: bigint } {
  if (targetAtomic <= 0n) throw new RangeError("The amount to send must be greater than zero.");
  const sorted = holdings.filter((holding) => holding.raw > 0n).sort((left, right) => (left.raw < right.raw ? -1 : left.raw > right.raw ? 1 : 0));
  const selected: Allocation<T>[] = [];
  let remaining = targetAtomic;
  let available = 0n;
  for (const holding of sorted) {
    if (remaining <= 0n) break;
    const take = holding.raw < remaining ? holding.raw : remaining;
    selected.push({ ...holding, sendAtomic: take });
    remaining -= take;
    available += holding.raw;
  }
  if (remaining > 0n) throw new InsufficientBalanceError(targetAtomic, available);
  return { selected, total: targetAtomic, available };
}
