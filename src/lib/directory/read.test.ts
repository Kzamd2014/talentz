/** Reading a whole staff directory from recorded-style sample answers. Nothing here calls out. */
import { describe, expect, it, vi } from "vitest";
import { directorySettings } from "./providers";
import { readDirectory, refreshAccess } from "./read";

const env = {
  DIRECTORY_MICROSOFT_CLIENT_ID: "ms",
  DIRECTORY_MICROSOFT_CLIENT_SECRET: "s",
  DIRECTORY_MICROSOFT_TENANT_ID: "contoso.onmicrosoft.com",
  DIRECTORY_GOOGLE_CLIENT_ID: "g",
  DIRECTORY_GOOGLE_CLIENT_SECRET: "s",
};
const microsoft = directorySettings("microsoft", env)!;
const google = directorySettings("google", env)!;
const NEXT = "https://graph.microsoft.com/v1.0/users?$skiptoken=2";

/** Answers each call in turn. */
const pages = (...answers: (Response | Error)[]) =>
  vi.fn<typeof fetch>(async () => {
    const next = answers.shift();
    if (!next || next instanceof Error) throw next ?? new Error("no more pages");
    return next;
  });

const msUser = (over: Record<string, unknown> = {}) => ({
  id: "u1",
  displayName: "Ada Obi",
  mail: "Ada@Contoso.test",
  department: "Wards",
  jobTitle: "Nurse",
  officeLocation: "Leeds",
  accountEnabled: true,
  userType: "Member",
  ...over,
});
const gUser = (over: Record<string, unknown> = {}) => ({
  id: "g1",
  customerId: "C01",
  primaryEmail: "ada@example.test",
  name: { fullName: "Ada Obi" },
  suspended: false,
  archived: false,
  organizations: [{ department: "Old team", title: "Trainee" }, { department: "Wards", title: "Nurse", primary: true }],
  relations: [{ type: "assistant", value: "pa@example.test" }, { type: "manager", value: "Sam@Example.test" }],
  locations: [{ type: "desk", area: "Leeds" }],
  ...over,
});

describe("reading Microsoft 365", () => {
  it("reads every page, asks only for what is kept, and finds each manager's email", async () => {
    const fetcher = pages(
      Response.json({ value: [msUser({ manager: { id: "u2" } })], "@odata.nextLink": NEXT }),
      Response.json({ value: [msUser({ id: "u2", displayName: "Sam Lee", mail: "sam@contoso.test", officeLocation: null })] }),
    );
    const read = await readDirectory(microsoft, "contoso.onmicrosoft.com", "key", fetcher);
    expect(read).toEqual({
      ok: true,
      leftOut: { guests: 0, turnedOff: 0 },
      entries: [
        { directoryId: "u1", name: "Ada Obi", email: "ada@contoso.test", department: "Wards", jobTitle: "Nurse", location: "Leeds", managerEmail: "sam@contoso.test", unclear: false },
        { directoryId: "u2", name: "Sam Lee", email: "sam@contoso.test", department: "Wards", jobTitle: "Nurse", location: null, managerEmail: null, unclear: false },
      ],
    });
    const asked = new URL(String(fetcher.mock.calls[0][0]));
    expect(asked.searchParams.get("$select")).toBe("id,displayName,mail,department,jobTitle,officeLocation,accountEnabled,userType");
    expect(asked.searchParams.get("$expand")).toBe("manager($select=id)");
    expect(String(fetcher.mock.calls[1][0])).toBe(NEXT);
  });

  it("leaves out guests and accounts that are turned off, and marks the ones that may not be a person", async () => {
    const read = await readDirectory(
      microsoft,
      "contoso.onmicrosoft.com",
      "key",
      pages(
        Response.json({
          value: [
            msUser(),
            msUser({ id: "guest", userType: "Guest" }),
            msUser({ id: "off", accountEnabled: false }),
            msUser({ id: "room", displayName: "Board room", mail: "board@contoso.test", department: null, jobTitle: null }),
            msUser({ id: "unsaid", accountEnabled: null }),
          ],
        }),
      ),
    );
    if (!read.ok) throw new Error(read.reason);
    expect(read.leftOut).toEqual({ guests: 1, turnedOff: 1 });
    expect(read.entries.map((e) => [e.directoryId, e.unclear])).toEqual([["u1", false], ["room", true], ["unsaid", true]]);
  });

  it("never sends the key to another address, even if a page says to", async () => {
    for (const link of ["https://evil.test/v1.0/users", "https://graph.microsoft.com.evil.test/v1.0/users", "https://graph.microsoft.com/v1.0/me/messages"]) {
      const fetcher = pages(Response.json({ value: [msUser()], "@odata.nextLink": link }));
      expect(await readDirectory(microsoft, "contoso.onmicrosoft.com", "key", fetcher)).toEqual({ ok: false, reason: "failed" });
      expect(fetcher).toHaveBeenCalledTimes(1);
    }
  });
});

describe("reading Google Workspace", () => {
  it("reads every page in the administrator's view", async () => {
    const fetcher = pages(
      Response.json({ users: [gUser()], nextPageToken: "p 2" }),
      Response.json({ users: [gUser({ id: "g2", suspended: true }), gUser({ id: "g3", archived: true }), gUser({ id: "g4", organizations: undefined, relations: undefined, locations: undefined })] }),
    );
    const read = await readDirectory(google, "C01", "key", fetcher);
    expect(read).toEqual({
      ok: true,
      leftOut: { guests: 0, turnedOff: 2 },
      entries: [
        { directoryId: "g1", name: "Ada Obi", email: "ada@example.test", department: "Wards", jobTitle: "Nurse", location: "Leeds", managerEmail: "sam@example.test", unclear: false },
        { directoryId: "g4", name: "Ada Obi", email: "ada@example.test", department: null, jobTitle: null, location: null, managerEmail: null, unclear: true },
      ],
    });
    const asked = new URL(String(fetcher.mock.calls[1][0]));
    expect(asked.searchParams.get("viewType")).toBe("admin_view");
    expect(asked.searchParams.get("pageToken")).toBe("p 2");
    expect(asked.searchParams.get("fields")).not.toMatch(/phone|photo|address|recovery/i);
  });

  it("refuses a different organization's directory", async () => {
    expect(await readDirectory(google, "C01", "key", pages(Response.json({ users: [gUser({ customerId: "C99" })] })))).toEqual({ ok: false, reason: "failed" });
  });
});

describe("a read that goes wrong", () => {
  it("gives nothing back when any page fails", async () => {
    const first = () => Response.json({ value: [msUser()], "@odata.nextLink": NEXT });
    const read = (...answers: (Response | Error)[]) => readDirectory(microsoft, "contoso.onmicrosoft.com", "key", pages(...answers));
    expect(await read(first(), new Error("offline"))).toEqual({ ok: false, reason: "failed" });
    expect(await read(first(), Response.json({}, { status: 503 }))).toEqual({ ok: false, reason: "failed" });
    expect(await read(first(), Response.json({ value: "nope" }))).toEqual({ ok: false, reason: "failed" });
    expect(await read(first(), Response.json({ value: [{ displayName: "No id" }] }))).toEqual({ ok: false, reason: "failed" });
    expect(await read(Response.json({ value: [] }))).toEqual({ ok: false, reason: "failed" });
    expect(await read(first(), Response.json({}, { status: 401 }))).toEqual({ ok: false, reason: "ended" });
    expect(await read(Response.json({}, { status: 403 }))).toEqual({ ok: false, reason: "not-admin" });
  });

  it("tells a busy Google from an account that isn't an administrator's", async () => {
    const busy = Response.json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, { status: 403 });
    expect(await readDirectory(google, "C01", "key", pages(busy))).toEqual({ ok: false, reason: "failed" });
  });

  it("stops at a directory that never ends", async () => {
    const endless = vi.fn<typeof fetch>(async () => Response.json({ value: [msUser()], "@odata.nextLink": NEXT }));
    expect(await readDirectory(microsoft, "contoso.onmicrosoft.com", "key", endless)).toEqual({ ok: false, reason: "failed" });
  });
});

describe("getting a fresh key", () => {
  const scope = "https://graph.microsoft.com/User.Read.All";
  it("returns the new lasting key when the provider replaces it", async () => {
    const fetcher = pages(Response.json({ access_token: "a", refresh_token: "r2", scope }));
    expect(await refreshAccess(microsoft, "r1", fetcher)).toEqual({ ok: true, accessToken: "a", refreshToken: "r2" });
    expect((fetcher.mock.calls[0][1]!.body as URLSearchParams).get("grant_type")).toBe("refresh_token");
    expect(await refreshAccess(google, "r1", pages(Response.json({ access_token: "a", scope: google.needed })))).toEqual({ ok: true, accessToken: "a", refreshToken: null });
  });

  it("tells ended access from a passing problem, and refuses wider access", async () => {
    for (const error of ["invalid_grant", "interaction_required", "consent_required"])
      expect(await refreshAccess(microsoft, "r1", pages(Response.json({ error }, { status: 400 })))).toEqual({ ok: false, reason: "ended" });
    expect(await refreshAccess(microsoft, "r1", pages(Response.json({ error: "invalid_client" }, { status: 401 })))).toEqual({ ok: false, reason: "failed" });
    expect(await refreshAccess(microsoft, "r1", pages(new Error("offline")))).toEqual({ ok: false, reason: "failed" });
    expect(await refreshAccess(microsoft, "r1", pages(Response.json({ access_token: "a", scope: `${scope} Mail.Read` })))).toEqual({ ok: false, reason: "wider" });
    expect(await refreshAccess(microsoft, "r1", pages(Response.json({ access_token: "a", scope: "User.Read" })))).toEqual({ ok: false, reason: "ended" });
  });
});
