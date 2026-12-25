import { beforeEach, describe, expect, it, vi } from "vitest";
import { recordActivity } from "@/lib/data/activity";
import { applyDirectory, reviewDirectory } from "@/lib/data/directory-people";
import * as demo from "@/lib/demo";
import { DB, expectRedirect, PRACTITIONER, sessionMock, signIn, signOut } from "@/test/actions";
import { applyDirectoryAction, reviewDirectoryAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/activity", () => ({ recordActivity: vi.fn() }));
vi.mock("@/lib/data/directory-people", () => ({ applyDirectory: vi.fn(), reviewDirectory: vi.fn() }));
vi.mock("@/lib/demo", () => ({ isDemo: vi.fn(() => false) }));

const review = vi.mocked(reviewDirectory);
const apply = vi.mocked(applyDirectory);
const CHOICES = { fingerprint: "f", adds: true, changes: true, unclear: [], leavers: [], allLeavers: false, managerLinks: [] };
const READ = { ok: true, departments: [{ name: "Wards", people: 2 }], chosen: ["Wards"], leftOut: { guests: 0, turnedOff: 0 }, preview: null, fingerprint: null } as const;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(demo.isDemo).mockReturnValue(false);
  signIn();
});

it("both need a signed-in owner, outside the demo", async () => {
  signOut();
  await expectRedirect(reviewDirectoryAction(), "/sign-in");
  await expectRedirect(applyDirectoryAction(CHOICES), "/sign-in");
  sessionMock.requirePractitioner.mockResolvedValue({ ...PRACTITIONER, role: "practitioner" });
  expect((await reviewDirectoryAction()).ok).toBe(false);
  expect((await applyDirectoryAction(CHOICES)).ok).toBe(false);
  signIn();
  vi.mocked(demo.isDemo).mockReturnValue(true);
  expect(await reviewDirectoryAction()).toMatchObject({ ok: false, error: expect.stringMatching(/demo/) });
  expect(await applyDirectoryAction(CHOICES)).toMatchObject({ ok: false, error: expect.stringMatching(/demo/) });
  expect(review).not.toHaveBeenCalled();
  expect(apply).not.toHaveBeenCalled();
});

describe("reviewing", () => {
  it("reads their own directory, and notes only that departments were chosen", async () => {
    review.mockResolvedValue({ ...READ, departments: [...READ.departments], chosen: [...READ.chosen] });
    await reviewDirectoryAction();
    expect(review).toHaveBeenCalledWith(DB, "org-a", undefined);
    expect(recordActivity).not.toHaveBeenCalled();
    await reviewDirectoryAction(["Wards"]);
    expect(review).toHaveBeenCalledWith(DB, "org-a", ["Wards"]);
    expect(recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "directory_departments", { text: "1 department" });
  });

  it("refuses a department list that isn't one", async () => {
    for (const bad of ["Wards", [1], Array(2001).fill("x"), ["x".repeat(300)]]) {
      expect((await reviewDirectoryAction(bad as string[])).ok).toBe(false);
    }
    expect(review).not.toHaveBeenCalled();
  });

  it("explains what went wrong, and when to reconnect", async () => {
    review.mockResolvedValue({ ok: false, reason: "ended" });
    expect(await reviewDirectoryAction()).toMatchObject({ ok: false, reconnect: true });
    review.mockResolvedValue({ ok: false, reason: "failed" });
    expect(await reviewDirectoryAction()).toMatchObject({ ok: false, reconnect: false, error: expect.stringMatching(/nothing was changed/i) });
    review.mockResolvedValue({ ok: false, reason: "too-many", people: 6200, departments: [{ name: "Wards", people: 6200 }], chosen: ["Wards"] });
    expect(await reviewDirectoryAction(["Wards"])).toMatchObject({ ok: false, error: expect.stringMatching(/6,200.*fewer/), departments: [{ name: "Wards", people: 6200 }] });
    expect(recordActivity).not.toHaveBeenCalled();
  });
});

describe("applying", () => {
  it("passes on only choices of the right shape, and notes counts, not names", async () => {
    apply.mockResolvedValue({ ok: true, summary: { added: 2, updated: 1, removed: 0, teamsCreated: 1, managersLinked: 0, leftAlone: 0 } });
    const sent = { ...CHOICES, adds: "yes", leavers: ["p1", 5], unclear: "x", managerLinks: [{ team: "Wards", manager: "sam@example.test", userId: "u" }, null], orgId: "org-b" };
    expect((await applyDirectoryAction(sent as never)).ok).toBe(true);
    expect(apply).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a", userId: "user-a" }), {
      fingerprint: "f",
      adds: false,
      changes: true,
      unclear: [],
      leavers: ["p1"],
      allLeavers: false,
      managerLinks: [{ team: "Wards", manager: "sam@example.test" }],
    });
    expect(recordActivity).toHaveBeenCalledWith(DB, expect.objectContaining({ orgId: "org-a" }), "directory_applied", { text: "2 added, 1 updated, 0 removed, 0 managers linked" });
  });

  it("says when the preview is out of date or saving failed, and notes nothing", async () => {
    apply.mockResolvedValue({ ok: false, reason: "changed" });
    expect(await applyDirectoryAction(CHOICES)).toMatchObject({ ok: false, changed: true });
    apply.mockRejectedValue(new Error("params: ada@example.test"));
    const log = vi.spyOn(console, "error");
    expect(await applyDirectoryAction(CHOICES)).toMatchObject({ ok: false, error: expect.stringMatching(/nothing was changed/i) });
    expect(log).not.toHaveBeenCalled();
    log.mockRestore();
    expect((await applyDirectoryAction(null as never)).ok).toBe(false);
    expect(recordActivity).not.toHaveBeenCalled();
  });
});
