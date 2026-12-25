// @vitest-environment node
import { createServer, type RequestListener } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { allowedUrl, isPublicAddress, publicLookup, serviceFetch } from "./fetch";

afterEach(() => vi.unstubAllEnvs());

describe("where requests to a sign-in service may go", () => {
  it("tells public addresses from private, special and wrapped ones", () => {
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700::1111", "2a00:1450:4001::1"]) expect(isPublicAddress(ip), ip).toBe(true);
    for (const ip of [
      "127.0.0.1", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "198.18.0.1",
      "::1", "::", "fe80::1", "fd00::1", "ff02::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "2001::1", "not-an-ip", "",
    ]) expect(isPublicAddress(ip), ip).toBe(false);
  });

  it("allows only https to public-looking hosts, unless the install says otherwise", () => {
    const allowed = (url: string, open = false) => allowedUrl(new URL(url), open);
    expect(allowed("https://acme.okta.com/oauth2/default")).toBe(true);
    for (const url of [
      "http://acme.okta.com", "https://localhost", "https://keycloak.internal", "https://127.0.0.1", "https://2130706433", "https://0x7f000001", "https://[::1]", "https://[::ffff:127.0.0.1]",
      "https://169.254.169.254/latest", "https://user:pw@acme.okta.com", "ftp://acme.okta.com",
    ]) expect(allowed(url), url).toBe(false);
    expect(allowed("http://keycloak.internal:8080", true)).toBe(true);
    expect(allowed("file:///etc/passwd", true)).toBe(false);
  });

  it("refuses a public name that leads to a private address, even as one of several", async () => {
    const ask = (addresses: string[], all: boolean) =>
      new Promise<{ code?: string; got: unknown }>((resolve) =>
        publicLookup(((_h: string, _o: unknown, done: (e: null, a: unknown) => void) => done(null, addresses.map((address) => ({ address, family: 4 })))) as never)("x.test", { all }, ((error: { code?: string } | null, got: unknown) =>
          resolve({ code: error?.code, got })) as never),
      );
    expect(await ask(["8.8.8.8"], false)).toEqual({ code: undefined, got: "8.8.8.8" });
    expect((await ask(["8.8.8.8", "8.8.4.4"], true)).got).toHaveLength(2);
    expect((await ask(["127.0.0.1"], false)).code).toBe("ENOTPUBLIC");
    expect((await ask(["8.8.8.8", "10.0.0.1"], true)).code).toBe("ENOTPUBLIC");
    expect((await ask([], true)).code).toBe("ENOTPUBLIC");
  });

  async function withServer(listener: RequestListener, run: (url: string) => Promise<void>) {
    const server = createServer(listener);
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    try {
      await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
    } finally {
      server.closeAllConnections();
      server.close();
    }
  }

  it("makes no request at all to a refused address", async () => {
    const listener = vi.fn<RequestListener>((_q, r) => void r.end("{}"));
    await withServer(listener, async (url) => {
      await expect(serviceFetch(url)).rejects.toThrow("Refused address");
      await expect(serviceFetch(url.replace("http:", "https:"))).rejects.toThrow("Refused address");
    });
    expect(listener).not.toHaveBeenCalled();
  });

  it("gives up at once on a reply that never becomes one", async () => {
    vi.stubEnv("COMPANY_SIGN_IN_ALLOW_PRIVATE", "on");
    for (const reply of ["HTTP/1.1 101 Switching Protocols\r\nUpgrade: x\r\nConnection: Upgrade\r\n\r\n", "HTTP/1.1 200 OK\r\ncontent-length: 50\r\n\r\nshort", ""]) {
      await withServer(
        (request) => void request.socket.end(reply),
        async (url) => {
          await expect(serviceFetch(url), reply).rejects.toThrow();
        },
      );
    }
  }, 5000);

  it("follows no redirects, and gives up on a reply that is too large", async () => {
    vi.stubEnv("COMPANY_SIGN_IN_ALLOW_PRIVATE", "on");
    const asked: string[] = [];
    await withServer(
      (request, response) => {
        asked.push(request.url!);
        if (request.url === "/go") response.writeHead(302, { location: "/inside" }).end();
        else response.end("x".repeat(1_100_000));
      },
      async (url) => {
        expect((await serviceFetch(`${url}/go`)).status).toBe(302);
        expect(asked).toEqual(["/go"]);
        await expect(serviceFetch(`${url}/big`)).rejects.toThrow("too large");
      },
    );
  });
});
