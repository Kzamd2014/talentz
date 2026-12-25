import { beforeEach, describe, expect, it, vi } from "vitest";
import { getChangeDeck, getResultsDeck } from "@/lib/data/slides";
import { DB, expectRedirect, ID, signIn, signOut } from "@/test/actions";
import { GET } from "./route";

vi.mock("next/navigation", async () => (await import("@/test/actions")).navigationMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/auth/session", async () => (await import("@/test/actions")).sessionMock);
vi.mock("@/lib/data/slides", () => ({ getChangeDeck: vi.fn(), getResultsDeck: vi.fn() }));

const get = (kind: string, id: string) => GET(new Request(`https://talentz.test/dashboard/slides/${kind}/${id}`), { params: Promise.resolve({ kind, id }) });

beforeEach(() => {
  vi.clearAllMocks();
  signIn();
});

describe("a report as slides", () => {
  it("needs a signed-in practitioner", async () => {
    signOut();
    await expectRedirect(get("results", ID), "/sign-in");
    expect(getResultsDeck).not.toHaveBeenCalled();
  });

  it("downloads their own organization's results", async () => {
    vi.mocked(getResultsDeck).mockResolvedValue({ name: "Spring pulse", file: Buffer.from("slides") });
    const res = await get("results", ID);
    expect(getResultsDeck).toHaveBeenCalledWith(DB, "org-a", "Org A", ID);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="spring-pulse.pptx"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toBe("slides");
  });

  it("downloads their own organization's change report", async () => {
    vi.mocked(getChangeDeck).mockResolvedValue({ name: "New rota", file: Buffer.from("slides") });
    const res = await get("change", ID);
    expect(getChangeDeck).toHaveBeenCalledWith(DB, "org-a", "Org A", ID);
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="new-rota.pptx"');
    vi.mocked(getChangeDeck).mockResolvedValue(null);
    expect((await get("change", ID)).status).toBe(404);
  });

  it("is not found for anything else, or when there is nothing to show", async () => {
    vi.mocked(getResultsDeck).mockResolvedValue(null);
    expect((await get("results", ID)).status).toBe(404);
    vi.mocked(getResultsDeck).mockClear();
    expect((await get("people", ID)).status).toBe(404);
    expect((await get("results", "nope")).status).toBe(404);
    expect(getResultsDeck).not.toHaveBeenCalled();
  });
});
