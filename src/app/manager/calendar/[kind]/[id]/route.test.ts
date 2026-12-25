import { beforeEach, describe, expect, it, vi } from "vitest";
import { requireManager } from "@/lib/auth/session";
import { managerEntry } from "@/lib/data/calendar";
import { DB, expectRedirect, ID, navigationMock } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", () => ({ requireManager: vi.fn() }));
vi.mock("@/lib/data/calendar", () => ({ managerEntry: vi.fn() }));

const get = (kind: string, id: string) => GET(new Request("https://talentz.test/x"), { params: Promise.resolve({ kind, id }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(requireManager).mockResolvedValue({ userId: "manager-1", email: "m@x.test", name: "", orgId: "org-a", orgName: "Org A" });
});

describe("a manager's calendar file", () => {
  it("needs a signed-in manager", async () => {
    vi.mocked(requireManager).mockImplementation(async () => navigationMock.redirect("/dashboard"));
    await expectRedirect(get("review", ID), "/dashboard");
    expect(managerEntry).not.toHaveBeenCalled();
  });

  it("asks as this manager, and is not found when they can't open it", async () => {
    vi.mocked(managerEntry).mockResolvedValueOnce({ key: "k", on: "2027-04-02", title: "Talent review", description: "" }).mockResolvedValueOnce(null);
    const res = await get("review", ID);
    expect(managerEntry).toHaveBeenCalledWith(DB, "org-a", "manager-1", "review", ID);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="review.ics"');
    expect((await get("review", ID)).status).toBe(404);
    expect((await get("review", "nope")).status).toBe(404);
    expect((await get("other", ID)).status).toBe(404);
    expect(managerEntry).toHaveBeenCalledTimes(2);
  });
});
