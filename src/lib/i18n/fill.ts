/** Put values into a sentence: fill("{n} of {total}", { n: 1, total: 9 }). Unknown names stay as they are. */
export function fill(text: string, values: Record<string, string | number>): string {
  // One pass, so a value that itself contains "{title}" is left alone.
  return text.replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(values, name) ? String(values[name]) : whole));
}
