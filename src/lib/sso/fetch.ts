/**
 * Requests to an organization's sign-in service. An owner types its address,
 * and its replies name more addresses, so every request goes through here:
 * - https only, and never to this machine or a private network. The address a
 *   name resolves to is checked at the moment of connecting, so a public name
 *   can't lead inside;
 * - no redirects, a size limit and a time limit.
 *
 * COMPANY_SIGN_IN_ALLOW_PRIVATE=on lifts the first rule, for an install used by
 * one organization whose sign-in service is on its own network.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import http from "node:http";
import https from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";
import { isPrivateHost } from "@/lib/ai/private-host";

const MAX_BYTES = 1_000_000;
const TIMEOUT = 10_000;

export const allowPrivate = (env: Record<string, string | undefined> = process.env) => env.COMPANY_SIGN_IN_ALLOW_PRIVATE === "on";

const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
  ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
  ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) blocked.addSubnet(net, bits, "ipv4");
// Ranges inside the public block that wrap another address, or are for documentation.
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) blocked.addSubnet(net, bits, "ipv6");
const publicV6 = new BlockList();
publicV6.addSubnet("2000::", 3, "ipv6");

/** True for an address on the public internet. Anything unclear is not. */
export function isPublicAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return !blocked.check(ip, "ipv4");
  return kind === 6 && publicV6.check(ip, "ipv6") && !blocked.check(ip, "ipv6");
}

/** Node's own lookup, refusing a name with any address that isn't public. */
export const publicLookup =
  (resolve: typeof dnsLookup = dnsLookup): LookupFunction =>
  (hostname, options, callback) => {
    resolve(hostname, { ...options, all: true }, (error, addresses) => {
      const found = addresses as LookupAddress[];
      if (error) return callback(error, "", 0);
      if (!found.length || !found.every((a) => isPublicAddress(a.address))) {
        return callback(Object.assign(new Error("The address isn't public"), { code: "ENOTPUBLIC" }), "", 0);
      }
      if (options.all) return (callback as unknown as (e: null, a: LookupAddress[]) => void)(null, found);
      callback(null, found[0].address, found[0].family);
    });
  };

/** True when the sign-in service may be at this address. */
export function allowedUrl(url: URL, open = allowPrivate()): boolean {
  if (url.username || url.password) return false;
  if (open) return url.protocol === "https:" || url.protocol === "http:";
  if (url.protocol !== "https:") return false;
  const host = url.hostname.replace(/^\[|\]$/g, "");
  return isIP(host) ? isPublicAddress(host) : !isPrivateHost(host);
}

type Options = { method?: string; headers?: Record<string, string>; body?: unknown; signal?: AbortSignal };

export async function serviceFetch(address: string, { method = "GET", headers = {}, body, signal }: Options = {}): Promise<Response> {
  const url = new URL(address);
  const open = allowPrivate();
  if (!allowedUrl(url, open)) throw new Error("Refused address");
  const content = body == null ? undefined : body instanceof URLSearchParams ? body.toString() : typeof body === "string" ? body : null;
  if (content === null) throw new Error("Unexpected body");
  const limit = AbortSignal.timeout(TIMEOUT);
  return new Promise((resolve, reject) => {
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method,
        headers: { ...headers, ...(content === undefined ? {} : { "content-length": String(Buffer.byteLength(content)) }) },
        signal: signal ? AbortSignal.any([signal, limit]) : limit,
        // A new connection each time, so none made under another rule is reused.
        agent: false,
        ...(open ? {} : { lookup: publicLookup() }),
      },
      (reply) => {
        const pieces: Buffer[] = [];
        let size = 0;
        reply.on("data", (piece: Buffer) => {
          size += piece.length;
          if (size > MAX_BYTES) reply.destroy(new Error("Reply too large"));
          else pieces.push(piece);
        });
        reply.on("error", reject);
        reply.on("end", () => {
          const status = reply.statusCode ?? 0;
          if (status < 200 || status > 599) return reject(new Error("Unexpected reply"));
          const kept = new Headers();
          for (const [name, value] of Object.entries(reply.headers)) if (value !== undefined) kept.set(name, Array.isArray(value) ? value.join(", ") : value);
          const empty = status === 204 || status === 205 || status === 304;
          resolve(new Response(empty ? null : Buffer.concat(pieces), { status, headers: kept }));
        });
      },
    );
    request.on("error", reject);
    // A reply that switches to another protocol, or ends early, never reaches "end" above.
    request.on("upgrade", (_reply, socket) => {
      socket.destroy();
      reject(new Error("Unexpected reply"));
    });
    request.on("close", () => reject(new Error("The connection closed early")));
    request.end(content);
  });
}
