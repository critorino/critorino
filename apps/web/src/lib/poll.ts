const HOUR = 3_600_000;

/** The pauses for something that takes minutes, and now and then hours. */
export const unhurried = (elapsedMs: number): number | null => (elapsedMs < 3 * HOUR ? 30_000 : elapsedMs < 24 * HOUR ? 120_000 : null);

/** Enough for somebody to go on typing, so that a price is asked for once and not for every digit. */
export const aMoment = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 350));

/**
 * Asks now and then again and again until `ask` says that the answer is final, and at once when the person comes back to the
 * page, because phones put pages to sleep. `wait` gives the pause after so much time, or null to ask only when they come back.
 * Returns what stops it.
 */
export function poll(ask: () => Promise<boolean>, wait: (elapsedMs: number) => number | null): () => void {
  const begun = Date.now();
  let timer: number | undefined;
  let asking = false;
  let over = false;
  const stop = (): void => {
    over = true;
    window.clearTimeout(timer);
    document.removeEventListener("visibilitychange", wake);
  };
  const run = async (): Promise<void> => {
    if (asking || over) return;
    asking = true;
    window.clearTimeout(timer);
    const final = await ask().catch(() => false);
    asking = false;
    if (over) return;
    if (final) return stop();
    const pause = wait(Date.now() - begun);
    if (pause !== null) timer = window.setTimeout(() => void run(), pause);
  };
  const wake = (): void => { if (!document.hidden) void run(); };
  document.addEventListener("visibilitychange", wake);
  void run();
  return stop;
}
