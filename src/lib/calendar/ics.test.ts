import { describe, expect, it } from "vitest";
import { calendarDay, calendarFile } from "./ics";

const now = new Date("2026-12-25T03:04:05.678Z");
const lines = (file: string) => file.replace(/\r\n /g, "").split("\r\n");

describe("calendarFile", () => {
  const file = calendarFile({ key: "check-in|2026-12-31", on: "2026-12-31", title: "Development plan check-in", description: "Open your plan." }, now);

  it("is a whole calendar with one event, in the order and form calendars expect", () => {
    expect(lines(file)).toEqual([
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Talentz//Calendar//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "BEGIN:VEVENT",
      expect.stringMatching(/^UID:[0-9a-f]{32}@talentz$/),
      "DTSTAMP:20261225T030405Z",
      "DTSTART;VALUE=DATE:20261231",
      "DTEND;VALUE=DATE:20270101",
      "SUMMARY:Development plan check-in",
      "DESCRIPTION:Open your plan.",
      "CLASS:PRIVATE",
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
      "END:VCALENDAR",
      "",
    ]);
  });

  it("keeps the same id for the same entry, so adding it twice doesn't show it twice", () => {
    const uid = (key: string) => lines(calendarFile({ key, on: "2026-12-31", title: "x", description: "x" })).find((l) => l.startsWith("UID:"));
    expect(uid("a")).toBe(uid("a"));
    expect(uid("a")).not.toBe(uid("b"));
  });

  it("escapes text, so a title can't add lines of its own", () => {
    const odd = calendarFile({ key: "k", on: "2026-12-31", title: "Plan; a, b\\c\r\nATTENDEE:x\rURL:y", description: "" }, now);
    expect(lines(odd)).toContain("SUMMARY:Plan\\; a\\, b\\\\c\\nATTENDEE:x\\nURL:y");
    expect(lines(odd).filter((l) => /^(ATTENDEE|URL)/.test(l))).toEqual([]);
  });

  it("folds long lines at 75 bytes without splitting a character", () => {
    const title = "Équipe 🌍 ".repeat(30).trim();
    const long = calendarFile({ key: "k", on: "2026-12-31", title, description: "" }, now);
    for (const line of long.split("\r\n")) expect(Buffer.byteLength(line)).toBeLessThanOrEqual(75);
    expect(lines(long)).toContain(`SUMMARY:${title}`);
  });
});

describe("calendarDay", () => {
  it("accepts real days only", () => {
    expect(calendarDay("2028-02-29")).toBe("2028-02-29");
    for (const bad of [null, "", "2026-02-29", "2026-13-01", "2026-1-1", "2026-12-31T00:00", "2026-12-31\r\nX:1"]) expect(calendarDay(bad)).toBeNull();
  });
});
