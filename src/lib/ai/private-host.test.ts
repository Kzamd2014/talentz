import { describe, expect, it } from "vitest";
import { isPrivateHost } from "./private-host";

describe("isPrivateHost", () => {
  it.each([
    "localhost", "app.localhost", "printer.local", "db.internal", "127.0.0.1", "127.1.2.3", "10.0.0.5",
    "172.16.0.1", "172.31.255.255", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0",
    "[::1]", "[::]", "[fd00::1]", "[fe80::1]", "[::ffff:127.0.0.1]", "[::ffff:a00:1]",
  ])("blocks %s", (host) => expect(isPrivateHost(host)).toBe(true));

  it.each(["api.deepseek.com", "api.openai.com", "8.8.8.8", "172.32.0.1", "172.15.0.1", "100.128.0.1", "[2606:4700::1111]"])(
    "allows %s",
    (host) => expect(isPrivateHost(host)).toBe(false),
  );

  it("sees through number tricks because URL normalizes them", () => {
    for (const raw of ["http://2130706433/", "http://0x7f.1/", "http://017700000001/"]) {
      expect(isPrivateHost(new URL(raw).hostname)).toBe(true);
    }
  });
});
