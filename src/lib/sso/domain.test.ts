import { describe, expect, it, vi } from "vitest";
import { cleanDomain, emailDomain } from "./domain";
import { dnsServers, proofRecordName } from "./dns";

describe("email domains", () => {
  it("puts every spelling of a domain in one form", () => {
    for (const raw of ["example.com", " Example.COM ", "@example.com", "example.com."]) expect(cleanDomain(raw)).toBe("example.com");
    expect(cleanDomain("bücher.example")).toBe("xn--bcher-kva.example");
  });

  it("refuses anything that isn't a plain domain name", () => {
    for (const raw of ["", "localhost", "example", "https://example.com", "example.com/x", "a@example.com", "example.com:443", "127.0.0.1", "0x7f.1", "[::1]", "-a.example", "a..example", "*.example.com", "exa mple.com", "example.com#x", "example.com%2e", null, 7]) {
      expect(cleanDomain(raw), String(raw)).toBeNull();
    }
  });

  it("reads the domain of an address, and never from an odd one", () => {
    expect(emailDomain("Pat@Example.com")).toBe("example.com");
    for (const raw of ["pat", "pat@evil.test@example.com", "pat@example.com ,x", "@example.com", "pat@example.com.", "pat@\uff45xample.com", "pat@exam\u00adple.com", undefined]) expect(emailDomain(raw), String(raw)).toBeNull();
  });

  it("asks for the record under its own name, from the server's own DNS unless told otherwise", () => {
    expect(proofRecordName("example.com")).toBe("_talentz-challenge.example.com");
    expect(dnsServers({})).toEqual([]);
    expect(dnsServers({ DNS_SERVERS: "10.0.0.2, 10.0.0.3:5353" })).toEqual(["10.0.0.2", "10.0.0.3:5353"]);
  });
});

describe("DNS lookups", () => {
  it("tells a missing record apart from DNS not answering, and joins long records", async () => {
    const resolveTxt = vi.fn();
    vi.doMock("node:dns/promises", () => ({ Resolver: class { setServers() {} resolveTxt = resolveTxt; } }));
    vi.resetModules();
    const { lookUpTxt } = await import("./dns");
    resolveTxt.mockResolvedValueOnce([["talentz-", "verify=1"], ["other"]]);
    expect(await lookUpTxt("x")).toEqual({ state: "found", values: ["talentz-verify=1", "other"] });
    for (const [code, state] of [["ENOTFOUND", "none"], ["ENODATA", "none"], ["ETIMEOUT", "failed"], ["ESERVFAIL", "failed"], ["ECONNREFUSED", "failed"]]) {
      resolveTxt.mockRejectedValueOnce(Object.assign(new Error(code), { code }));
      expect(await lookUpTxt("x"), code).toEqual({ state });
    }
  });
});
