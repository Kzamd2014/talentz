/**
 * A small zip writer on Node's own compression, enough for Office files.
 * Every entry carries the same fixed date, so a file never says when it was
 * made and the same input always gives the same bytes.
 */
import { crc32, deflateRawSync } from "node:zlib";

export type ZipEntry = { name: string; data: string | Buffer };

/** January 1, 1980, the earliest date a zip can hold. */
const DOS_DATE = 0x21;

export function zip(entries: ZipEntry[]): Buffer {
  const files: Buffer[] = [];
  const index: Buffer[] = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const raw = typeof data === "string" ? Buffer.from(data, "utf8") : data;
    const packed = deflateRawSync(raw);
    const path = Buffer.from(name, "utf8");
    // The fields the file header and the index entry share.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0); // version needed
    shared.writeUInt16LE(0x0800, 2); // names are UTF-8
    shared.writeUInt16LE(8, 4); // deflate
    shared.writeUInt16LE(0, 6);
    shared.writeUInt16LE(DOS_DATE, 8);
    shared.writeUInt32LE(crc32(raw), 10);
    shared.writeUInt32LE(packed.length, 14);
    shared.writeUInt32LE(raw.length, 18);
    shared.writeUInt16LE(path.length, 22);

    files.push(Buffer.from([0x50, 0x4b, 3, 4]), shared, path, packed);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(offset, 10);
    index.push(Buffer.from([0x50, 0x4b, 1, 2, 20, 0]), shared, rest, path);
    offset += 30 + path.length + packed.length;
  }
  const directory = Buffer.concat(index);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...files, directory, end]);
}
