/** What the site says about the newest version. Versions before `safeFrom` have a known security problem. */
export interface Latest {
  version: string;
  safeFrom: string;
}

export interface NewerVersion {
  version: string;
  urgent: boolean;
}

const parts = (version: unknown): number[] | null =>
  typeof version === "string" && /^\d{1,5}(?:\.\d{1,5}){2}$/.test(version) ? version.split(".").map(Number) : null;

function older(a: number[], b: number[]): boolean {
  const at = a.findIndex((part, index) => part !== b[index]);
  return at >= 0 && a[at]! < b[at]!;
}

/** The version to tell the person about. Null when theirs is the newest, or the site's answer makes no sense. */
export function newerVersion(mine: string, latest: Latest): NewerVersion | null {
  const [own, newest, safe] = [parts(mine), parts(latest.version), parts(latest.safeFrom)];
  if (!own || !newest || !older(own, newest)) return null;
  return { version: latest.version, urgent: Boolean(safe && older(own, safe)) };
}
