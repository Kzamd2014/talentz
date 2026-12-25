import { beforeEach, describe, expect, it, vi } from "vitest";
import * as activity from "@/lib/data/activity";
import * as domains from "@/lib/data/domains";
import * as demo from "@/lib/demo";
import { DB, expectRedirect, form, ID, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { addDomainAction, removeDomainAction, verifyDomainAction } from "./domain-actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/domains", () => ({ MAX_DOMAINS: 10, addDomain: vi.fn(), verifyDomain: vi.fn(), removeDomain: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));

const m = { add: vi.mocked(domains.addDomain), verify: vi.mocked(domains.verifyDomain), remove: vi.mocked(domains.removeDomain) };
const record = vi.mocked(activity.recordActivity);
const calls = () => [addDomainAction({}, form({ domain: "example.com" })), verifyDomainAction({}, form({ id: ID })), removeDomainAction(ID)];
const untouched = () => {
  for (const fn of [...Object.values(m), record]) expect(fn).not.toHaveBeenCalled();
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

describe("domain actions", () => {
  it("need a signed-in owner, and do nothing in the demo", async () => {
    signOut();
    for (const call of calls()) await expectRedirect(call, "/sign-in");
    signIn();
    sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
    for (const call of calls()) expect((await call).error).toMatch(/Only an owner/);
    signIn();
    vi.mocked(demo.isDemo).mockReturnValue(true);
    for (const call of calls()) expect((await call).error).toMatch(/demo/);
    untouched();
  });

  it("work in the signed-in owner's organization, and note what changed", async () => {
    m.add.mockResolvedValue({ ok: true, domain: "example.com" });
    m.verify.mockResolvedValue({ ok: true, domain: "example.com", already: false, required: false });
    m.remove.mockResolvedValue("example.com");
    for (const call of calls()) expect((await call).error).toBeUndefined();
    for (const fn of Object.values(m)) expect(fn.mock.calls[0].slice(0, 2)).toEqual([DB, PRACTITIONER]);
    expect(record.mock.calls.map((c) => c.slice(2))).toEqual([
      ["domain_added", { text: "example.com" }],
      ["domain_verified", { text: "example.com" }],
      ["domain_removed", { text: "example.com" }],
    ]);
  });

  it("say why a domain wasn't proved, and note nothing", async () => {
    for (const [reason, text] of [["no-record", /didn't find the record/], ["wrong-record", /value is different/], ["lookup-failed", /couldn't reach/], ["taken", /Another organization/]] as const) {
      m.verify.mockResolvedValueOnce({ ok: false, reason });
      expect((await verifyDomainAction({}, form({ id: ID }))).error).toMatch(text);
    }
    m.verify.mockResolvedValueOnce({ ok: true, domain: "example.com", already: true, required: false });
    await verifyDomainAction({}, form({ id: ID }));
    expect(record).not.toHaveBeenCalled();
    m.verify.mockClear();
    expect((await verifyDomainAction({}, form({ id: "x" }))).error).toMatch(/Reload/);
    expect(m.verify).not.toHaveBeenCalled();
  });
});
