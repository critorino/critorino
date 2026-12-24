const VERSION = /^\d+\.\d+\.\d+/;

const versions = (changelog: string): string[] => changelog.replace(/\r\n/g, "\n").split(/^## (?=\d)/m).slice(1);

export const newestNotes = (changelog: string): string | undefined => VERSION.exec(versions(changelog)[0] ?? "")?.[0];

/** Versions before this one have a known security problem: the newest whose notes have a "### Security" part, or else the first. */
export function safeFrom(changelog: string): string {
  const all = versions(changelog);
  const name = VERSION.exec(all.find((notes) => /^### Security\s*$/m.test(notes)) ?? all.at(-1) ?? "")?.[0];
  if (!name) throw new Error("CHANGELOG.md names no version.");
  return name;
}
