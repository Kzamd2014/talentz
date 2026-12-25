import { redirect } from "next/navigation";
import { describe, expect, it } from "vitest";
import { orOffline } from "./or-offline";

describe("orOffline", () => {
  it("passes the answer through", async () => {
    await expect(orOffline(Promise.resolve({ ok: true }), { ok: false })).resolves.toEqual({ ok: true });
  });

  it("gives the fallback when the server can't be reached", async () => {
    await expect(orOffline(Promise.reject(new TypeError("Failed to fetch")), { ok: false })).resolves.toEqual({ ok: false });
  });

  it("lets a redirect through, such as to the sign-in page", async () => {
    const call = (async () => redirect("/sign-in"))();
    await expect(orOffline<unknown>(call, null)).rejects.toThrow("NEXT_REDIRECT");
  });
});
