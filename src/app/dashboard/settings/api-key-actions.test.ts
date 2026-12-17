import { beforeEach, describe, expect, it, vi } from "vitest";
import * as keys from "@/lib/data/api-keys";
import { DB, expectRedirect, form, ID, mockedFns, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { createApiKeyAction, revokeApiKeyAction } from "./api-key-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/api-keys", () => ({ createApiKey: vi.fn(), revokeApiKey: vi.fn(), MAX_KEY_NAME: 60, MAX_KEYS: 20 }));

const m = vi.mocked(keys);

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("API key actions", () => {
  it("need a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(createApiKeyAction({}, form({ name: "HR sync" })), "/sign-in");
    await expectRedirect(revokeApiKeyAction(ID), "/sign-in");
    for (const fn of mockedFns(m)) expect(fn).not.toHaveBeenCalled();
  });

  it("are for owners only", async () => {
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    expect(await createApiKeyAction({}, form({ name: "HR sync" }))).toEqual({ error: expect.stringMatching(/owner/) });
    expect(await revokeApiKeyAction(ID)).toEqual({ error: expect.stringMatching(/owner/) });
    expect(m.createApiKey).not.toHaveBeenCalled();
    expect(m.revokeApiKey).not.toHaveBeenCalled();
  });

  it("create a named key in the owner's organization and show it once", async () => {
    m.createApiKey.mockResolvedValue({ ok: true, key: "tz_secret", id: ID });
    const result = await createApiKeyAction({}, form({ name: "  HR   sync ", scope: "read_write", orgId: "org-b" }));
    expect(m.createApiKey).toHaveBeenCalledWith(DB, PRACTITIONER, { name: "HR sync", scope: "read_write" });
    expect(result).toEqual({ key: "tz_secret", name: "HR sync", saved: 1 });
    await createApiKeyAction({}, form({ name: "Reports", scope: "admin" }));
    expect(m.createApiKey).toHaveBeenLastCalledWith(DB, PRACTITIONER, { name: "Reports", scope: "read" });
    expect(await createApiKeyAction({}, form({ name: "" }))).toMatchObject({ fieldError: expect.any(String) });
    m.createApiKey.mockResolvedValue({ ok: false, reason: "demo" });
    expect(await createApiKeyAction({}, form({ name: "x" }))).toEqual({ error: expect.stringMatching(/demo/) });
  });

  it("revoke a key by id", async () => {
    m.revokeApiKey.mockResolvedValue("ok");
    expect(await revokeApiKeyAction(ID)).toEqual({});
    expect(m.revokeApiKey).toHaveBeenCalledWith(DB, PRACTITIONER, ID);
    expect(await revokeApiKeyAction("not-a-uuid")).toEqual({ error: expect.any(String) });
  });
});
