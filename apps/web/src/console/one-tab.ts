/* Each tab keeps the whole vault in memory and saves all of it, so two would write over each other's payment requests. One tab
   holds the console, and opening it in another moves it there. */

const NAME = "critorino.console";
const PATIENCE_MS = 2_000;

type Note = "give" | "given" | "busy";

let release: () => void = () => {};
let taken: () => void = () => {};

function hold(options: LockOptions): Promise<boolean> {
  return new Promise((held) => {
    navigator.locks.request(NAME, options, (lock) => {
      held(lock !== null);
      return lock && new Promise<void>((done) => { release = done; });
    }).catch(() => taken());
  });
}

function answer(channel: BroadcastChannel): Promise<Note | null> {
  return new Promise((resolve) => {
    channel.onmessage = ({ data }: MessageEvent<Note>) => { if (data !== "give") resolve(data); };
    window.setTimeout(() => resolve(null), PATIENCE_MS);
    channel.postMessage("give" satisfies Note);
  });
}

/** Resolves once this tab has the console, or false while the one that has it is sending money. */
export async function holdConsole(): Promise<boolean> {
  if (!("locks" in navigator) || (await hold({ ifAvailable: true }))) return true;
  const channel = new BroadcastChannel(NAME);
  const said = await answer(channel);
  channel.close();
  // A tab that does not answer is stuck.
  return said === "busy" ? false : hold(said === "given" ? {} : { steal: true });
}

export function releaseConsole(): void {
  release();
  release = () => {};
}

/**
 * Hands the console over when another tab asks for it. `leave` saves and closes it here, and says whether it could, or null when
 * this tab does not have it. `onTaken` runs when it was taken without asking, because this tab did not answer: nothing may be saved.
 */
export function answerOtherTabs(leave: () => Promise<boolean | null>, onTaken: () => void): void {
  if (!("locks" in navigator)) return;
  taken = onTaken;
  const channel = new BroadcastChannel(NAME);
  channel.onmessage = async ({ data }: MessageEvent<Note>) => {
    const left = data === "give" ? await leave() : null;
    if (left !== null) channel.postMessage((left ? "given" : "busy") satisfies Note);
  };
}
