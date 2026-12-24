/** How an address is written in the list of reported ones: scrambled, so the list accuses nobody by name. */
export async function addressMark(address: string): Promise<string> {
  const plain = /^0x/i.test(address) ? address.toLowerCase() : address;
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(plain)));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function isBlocked(addresses: readonly string[], marks: unknown): Promise<boolean> {
  if (!Array.isArray(marks) || !marks.length) return false;
  const listed = new Set(marks);
  return (await Promise.all(addresses.map(addressMark))).some((mark) => listed.has(mark));
}
