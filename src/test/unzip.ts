import { inflateRawSync } from "node:zlib";

/** Every file in a zip, by name, opening the workbooks inside a PowerPoint file too ("chart.xlsx!xl/..."). For tests. */
export function unzip(file: Buffer, prefix = ""): Map<string, string> {
  const out = new Map<string, string>();
  let at = file.readUInt32LE(file.length - 6);
  for (let left = file.readUInt16LE(file.length - 12); left > 0; left--) {
    const size = file.readUInt32LE(at + 20);
    const nameLength = file.readUInt16LE(at + 28);
    const local = file.readUInt32LE(at + 42);
    const name = file.toString("utf8", at + 46, at + 46 + nameLength);
    const start = local + 30 + file.readUInt16LE(local + 26) + file.readUInt16LE(local + 28);
    const data = inflateRawSync(file.subarray(start, start + size));
    if (name.endsWith(".xlsx")) for (const [k, v] of unzip(data, `${prefix}${name}!`)) out.set(k, v);
    else out.set(prefix + name, data.toString("utf8"));
    at += 46 + nameLength;
  }
  return out;
}

/** Everything written anywhere in the file, to check that something is not in it. */
export const allText = (file: Buffer) => [...unzip(file)].map(([name, text]) => `${name}\n${text}`).join("\n");
