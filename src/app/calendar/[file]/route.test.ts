import { describe, expect, it, vi } from "vitest";

vi.mock("@/db", () => ({
  getDb: () => {
    throw new Error("A calendar file must not touch the database.");
  },
}));

import { GET } from "./route";

const get = (path: string) => {
  const url = new URL(path, "http://localhost:3000");
  return GET(new Request(url), { params: Promise.resolve({ file: url.pathname.split("/").pop()! }) });
};

describe("GET /calendar/[file]", () => {
  it("gives a survey's closing day and time, and nothing about which survey", async () => {
    const res = await get("/calendar/survey-closes.ics?on=2026-12-31&at=23:59");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/calendar; charset=utf-8");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="survey-closes.ics"');
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("set-cookie")).toBeNull();
    const text = (await res.text()).replace(/\r\n /g, "");
    expect(text).toContain("DTSTART;VALUE=DATE:20261231\r\n");
    expect(text).toContain("SUMMARY:Survey closes at 23:59\r\n");
    expect(text).toContain("DESCRIPTION:Use the link in your email or the code on your card.\r\n");
    expect(text).not.toMatch(/https?:/);
  });

  it("gives a plan check-in day", async () => {
    const text = await (await get("/calendar/check-in.ics?on=2027-01-15")).text();
    expect(text).toContain("DTSTART;VALUE=DATE:20270115\r\n");
    expect(text).toContain("SUMMARY:Development plan check-in\r\n");
  });

  it("never puts anything else from the address in the file", async () => {
    const res = await get("/calendar/survey-closes.ics?on=2026-12-31&at=23:59&title=Feedback+for+Kim&token=K7MQ2XR4TB");
    expect(await res.text()).not.toMatch(/Kim|K7MQ2/);
  });

  it("refuses days, times and files it doesn't know", async () => {
    for (const path of [
      "/calendar/survey-closes.ics",
      "/calendar/survey-closes.ics?on=2026-02-30&at=23:59",
      "/calendar/survey-closes.ics?on=2026-12-31",
      "/calendar/survey-closes.ics?on=2026-12-31&at=24:00",
      "/calendar/check-in.ics?on=soon",
      "/calendar/other.ics?on=2026-12-31",
    ]) {
      expect((await get(path)).status, path).toBe(404);
    }
  });
});
