import { beforeEach, describe, expect, it, vi } from "vitest";
import * as feedback from "@/lib/data/feedback";
import { DB, form } from "@/test/actions";
import { suggestRaterAction } from "./actions";

vi.mock("next/cache", async () => (await import("@/test/actions")).cacheMock);
vi.mock("@/db", async () => (await import("@/test/actions")).dbMock);
vi.mock("@/lib/data/feedback", () => ({ suggestRater: vi.fn() }));

const m = vi.mocked(feedback);
const TOKEN = "t".repeat(43);

beforeEach(() => vi.clearAllMocks());

describe("suggestRaterAction", () => {
  it("checks the email and group before anything else", async () => {
    expect(await suggestRaterAction(TOKEN, {}, form({ email: "nope", group: "boss-ish" }))).toEqual({
      fieldErrors: { email: expect.any(String), group: expect.any(String) },
    });
    expect(m.suggestRater).not.toHaveBeenCalled();
  });

  it("passes the suggestion on with the link, and answers the same whether or not they were invited", async () => {
    m.suggestRater.mockResolvedValue("ok");
    const result = await suggestRaterAction(TOKEN, {}, form({ email: " Sam@Acme.test ", group: "manager" }));
    expect(m.suggestRater).toHaveBeenCalledWith(DB, TOKEN, { email: "sam@acme.test", group: "manager" });
    expect(result).toEqual({ message: expect.stringContaining("sam@acme.test"), saved: 1 });
  });

  it("explains a dead link, a closed 360 and the person's own email", async () => {
    m.suggestRater.mockResolvedValue("invalid");
    expect((await suggestRaterAction(TOKEN, {}, form({ email: "a@b.test", group: "peer" }))).error).toMatch(/no longer works/);
    m.suggestRater.mockResolvedValue("closed");
    expect((await suggestRaterAction(TOKEN, {}, form({ email: "a@b.test", group: "peer" }))).error).toMatch(/closed/);
    m.suggestRater.mockResolvedValue("self");
    expect((await suggestRaterAction(TOKEN, {}, form({ email: "a@b.test", group: "peer" }))).fieldErrors?.email).toMatch(/own email/);
  });
});
