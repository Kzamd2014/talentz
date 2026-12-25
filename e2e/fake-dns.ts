/**
 * Browser tests only: a tiny DNS server that answers TXT questions, so proving
 * an email domain can be tested without a real one. The app asks it because
 * playwright.config.ts sets DNS_SERVERS.
 */
import { createSocket } from "node:dgram";

export const FAKE_DNS_PORT = 5354;

/** Start answering from `records` (name to values). Change the map at any time. */
export async function fakeDns(records: Map<string, string[]>) {
  const socket = createSocket("udp4");
  socket.on("message", (query, from) => {
    const labels: string[] = [];
    let at = 12;
    while (query[at]) {
      labels.push(query.subarray(at + 1, at + 1 + query[at]).toString());
      at += query[at] + 1;
    }
    const question = query.subarray(12, at + 5);
    const values = records.get(labels.join(".").toLowerCase()) ?? [];
    const header = Buffer.alloc(12);
    query.copy(header, 0, 0, 2);
    header.writeUInt16BE(values.length ? 0x8180 : 0x8183, 2); // 8183: no such name
    header.writeUInt16BE(1, 4);
    header.writeUInt16BE(values.length, 6);
    const answers = values.map((value) => {
      const text = Buffer.from(value);
      const record = Buffer.alloc(13);
      record.writeUInt16BE(0xc00c, 0); // the name asked about
      record.writeUInt16BE(16, 2); // TXT
      record.writeUInt16BE(1, 4);
      record.writeUInt32BE(0, 6);
      record.writeUInt16BE(text.length + 1, 10);
      record.writeUInt8(text.length, 12);
      return Buffer.concat([record, text]);
    });
    socket.send(Buffer.concat([header, question, ...answers]), from.port, from.address);
  });
  await new Promise<void>((resolve, reject) => {
    socket.once("error", reject);
    socket.bind(FAKE_DNS_PORT, "127.0.0.1", resolve);
  });
  return { close: () => new Promise<void>((resolve) => socket.close(() => resolve())) };
}
