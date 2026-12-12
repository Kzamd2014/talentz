/**
 * True when a URL hostname is clearly an internal address: loopback, private
 * ranges, link-local (including cloud metadata at 169.254.169.254) and common
 * internal names. Used so a signed-in practitioner can't point the server at
 * machines on its own network.
 *
 * This checks the written hostname only. A public name that resolves to a
 * private address isn't caught here.
 */
export function isPrivateHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return true;
  }
  // WHATWG URL already turns hex, octal and decimal IPv4 forms into dotted quads.
  const v4 = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) return isPrivateV4(v4.slice(1).map(Number));
  if (host.includes(":")) return isPrivateV6(host);
  return false;
}

function isPrivateV4([a, b]: number[]): boolean {
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168)
  );
}

function isPrivateV6(host: string): boolean {
  if (host === "::" || host === "::1") return true;
  if (/^f[cd]/.test(host) || /^fe[89ab]/.test(host)) return true; // unique local, link-local
  // IPv4-mapped, e.g. ::ffff:127.0.0.1 (URL normalizes it to ::ffff:7f00:1).
  const dotted = host.match(/^::ffff:(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (dotted) return isPrivateV4(dotted.slice(1).map(Number));
  const hex = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const hi = parseInt(hex[1], 16);
    return isPrivateV4([hi >> 8, hi & 255]);
  }
  return false;
}
