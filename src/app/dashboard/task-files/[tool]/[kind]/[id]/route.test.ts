import { beforeEach, describe, expect, it, vi } from "vitest";
import { planTasks } from "@/lib/data/task-files";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/task-files", () => ({ planTasks: vi.fn() }));

const get = (tool: string, kind: string, id: string) =>
  GET(new Request(`https://talentz.test/dashboard/task-files/${tool}/${kind}/${id}`), { params: Promise.resolve({ tool, kind, id }) });

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("a plan as a task file", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(get("asana", "action-plan", ID), "/sign-in");
    expect(planTasks).not.toHaveBeenCalled();
  });

  it("downloads their own organization's plan in the tool's format", async () => {
    vi.mocked(planTasks).mockResolvedValue({ tasks: [{ title: "Huddles" }], leftOut: [] });
    const res = await get("jira", "change-plan", ID);
    expect(planTasks).toHaveBeenCalledWith(DB, "org-a", "change-plan", ID);
    expect(res.headers.get("content-type")).toBe("text/csv; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="change-plan-jira.csv"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain('"Summary"');
  });

  it("is not found for anything else, or when nothing can be sent", async () => {
    vi.mocked(planTasks).mockResolvedValue(null);
    expect((await get("asana", "action-plan", ID)).status).toBe(404);
    vi.mocked(planTasks).mockResolvedValue({ tasks: [], leftOut: ["Coffee"] });
    expect((await get("asana", "change-plan", ID)).status).toBe(404);
    vi.mocked(planTasks).mockClear();
    expect((await get("planner", "action-plan", ID)).status).toBe(404);
    expect((await get("asana", "toString", ID)).status).toBe(404);
    expect((await get("asana", "action-plan", "nope")).status).toBe(404);
    expect(planTasks).not.toHaveBeenCalled();
  });
});
