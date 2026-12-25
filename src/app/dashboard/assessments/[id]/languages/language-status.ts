import type { SurveyTranslation } from "@/lib/data/translations";

/** Where a translation stands, in a few words. */
export function languageStatus(t: Pick<SurveyTranslation, "ready" | "ai" | "missing" | "changed" | "rows">): string {
  if (t.ready) return "Reviewed. People can choose it.";
  if (t.missing === t.rows.length) return "Not started. People can't choose it yet.";
  if (t.missing) return `${t.rows.length - t.missing} of ${t.rows.length} lines translated. People can't choose it yet.`;
  if (t.changed) return `${t.changed === 1 ? "1 line has" : `${t.changed} lines have`} changed since it was translated. Review it again before people can choose it.`;
  if (t.ai) return `Draft, with ${t.ai === 1 ? "1 line" : `${t.ai} lines`} written by AI. Someone fluent needs to review it before people can choose it.`;
  return "Draft, not reviewed. People can't choose it yet.";
}
