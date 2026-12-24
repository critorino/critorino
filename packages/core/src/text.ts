/** Text somebody else wrote: without control characters, nor the invisible marks that show the words after them backwards. */
export function tidyText(value: string, multiline = false): string {
  return value.replace(/\r\n?/g, "\n").replace(/[\u0000-\u001f\u007f]/g, (character) => (multiline && character === "\n" ? "\n" : " ")).replace(/[\u202a-\u202e\u2066-\u2069]/g, "").trim();
}
