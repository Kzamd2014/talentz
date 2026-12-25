/**
 * "Add to calendar" files (.ics, RFC 5545), made here with no outside call.
 * Every entry is a whole day with no time zone, so it lands on the same day
 * wherever the reader is. Other people can often see a calendar, so callers
 * must never pass a private link, a survey access code, a result or the name of the person
 * a 360 is about.
 */
import { createHash } from "node:crypto";
import { addDays, isoDay } from "@/lib/dev-plans/check-ins";

export type CalendarEntry = {
  /** Says which entry this is. The same key gives the same id, so adding it twice doesn't duplicate it. */
  key: string;
  /** The day, as yyyy-mm-dd. */
  on: string;
  title: string;
  description: string;
};

/** A real day as yyyy-mm-dd, or null. */
export function calendarDay(value: string | null): string | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const day = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(day.getTime()) && isoDay(day) === value ? value : null;
}

const escapeText = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/([;,])/g, "\\$1")
    .replace(/\r\n|\r|\n/g, "\\n");

/** Lines may hold 75 bytes; longer ones carry on after a line break and a space. */
function fold(line: string): string {
  const parts: string[] = [];
  let part = "";
  for (const char of line) {
    if (Buffer.byteLength(part + char) > 75) {
      parts.push(part);
      part = " ";
    }
    part += char;
  }
  return [...parts, part].join("\r\n");
}

export function calendarFile({ key, on, title, description }: CalendarEntry, now = new Date()): string {
  const plain = (iso: string) => iso.replaceAll("-", "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Talentz//Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${createHash("sha256").update(key).digest("hex").slice(0, 32)}@talentz`,
    `DTSTAMP:${now.toISOString().replace(/[-:]|\.\d+/g, "")}`,
    `DTSTART;VALUE=DATE:${plain(on)}`,
    `DTEND;VALUE=DATE:${plain(addDays(on, 1))}`,
    `SUMMARY:${escapeText(title)}`,
    `DESCRIPTION:${escapeText(description)}`,
    // Colleagues who can open this calendar see only that something is there, and the day isn't marked busy.
    "CLASS:PRIVATE",
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map((line) => `${fold(line)}\r\n`).join("");
}

/** The download itself. `file` is one of our own fixed names, never text someone typed. */
export function calendarResponse(file: string, entry: CalendarEntry): Response {
  return new Response(calendarFile(entry), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "no-store",
    },
  });
}
