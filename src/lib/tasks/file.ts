/**
 * Plans as files Asana and Jira can import, made here with no account or key.
 * The columns follow each tool's own import guide (checked Dec 25, 2026):
 * https://help.asana.com/s/article/preparing-data-for-csv-import
 * https://support.atlassian.com/jira-software-cloud/docs/create-issues-using-the-csv-importer/
 * Microsoft Planner has no file import, so it isn't here.
 */
import { csvCell } from "@/lib/export/csv";

export const TASK_TOOLS = ["asana", "jira"] as const;
export type TaskTool = (typeof TASK_TOOLS)[number];

export const TASK_PLANS = ["action-plan", "change-plan"] as const;
export type TaskPlan = (typeof TASK_PLANS)[number];

export const isTaskTool = (value: string): value is TaskTool => (TASK_TOOLS as readonly string[]).includes(value);
export const isTaskPlan = (value: string): value is TaskPlan => (TASK_PLANS as readonly string[]).includes(value);

/** One action. `stage` is only in change plans. */
export type Task = { title: string; detail?: string; owner?: string; due?: string; stage?: string };

const EMAIL = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/;
const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];

function monthNumber(word: string): number {
  const w = word.toLowerCase();
  return w === "sept" ? 9 : MONTHS.findIndex((m) => m === w || m.slice(0, 3) === w) + 1;
}

/**
 * The day someone typed, as yyyy-mm-dd, or null. Only a whole date that can
 * mean one day counts: 3/4/2027 could be March or April, and one wrong value
 * can stop a tool reading the whole date column.
 */
export function plainDay(text: string | undefined): string | null {
  const t = (text ?? "").trim();
  let parts: [year: string, month: number, day: string] | null = null;
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) parts = [m[1], Number(m[2]), m[3]];
  m = /^(\d{1,2})(?:st|nd|rd|th)? ([a-z]+),? (\d{4})$/i.exec(t);
  if (m) parts = [m[3], monthNumber(m[2]), m[1]];
  m = /^([a-z]+) (\d{1,2})(?:st|nd|rd|th)?,? (\d{4})$/i.exec(t);
  if (m) parts = [m[3], monthNumber(m[1]), m[2]];
  if (!parts) return null;
  const iso = `${parts[0]}-${String(parts[1]).padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  const day = new Date(`${iso}T00:00:00Z`);
  // A day that doesn't exist, such as 30 February, rolls over or is invalid.
  return !Number.isNaN(day.getTime()) && day.toISOString().slice(0, 10) === iso ? iso : null;
}

const usDay = (iso: string) => `${iso.slice(5, 7)}/${iso.slice(8)}/${iso.slice(0, 4)}`;

/**
 * The file's text. Owners go in the assignee column only as an email address,
 * which is what both tools match on; a name goes in the description, and so
 * does a due date that isn't a plain day.
 */
export function taskFile(tool: TaskTool, tasks: Task[]): string {
  const staged = tasks.some((t) => t.stage);
  const rows = tasks.map((t) => {
    const title = t.title.replace(/\s+/g, " ").trim();
    const day = plainDay(t.due);
    const email = t.owner && EMAIL.test(t.owner) ? t.owner : "";
    const extra = [t.owner && !email ? `Who: ${t.owner}` : "", t.due && !day ? `By when: ${t.due}` : ""].filter(Boolean).join("\n");
    const description = [t.detail, extra].filter(Boolean).join("\n\n");
    return tool === "asana"
      ? [title, description, ...(staged ? [t.stage ?? ""] : []), email, day ? usDay(day) : ""]
      : [title, description, email, day ?? "", ...(staged ? [t.stage ?? ""] : [])];
  });
  const header =
    tool === "asana"
      ? ["Name", "Description", ...(staged ? ["Section"] : []), "Assignee", "Due Date"]
      : ["Summary", "Description", "Assignee", "Due date", ...(staged ? ["Labels"] : [])];
  return [header, ...rows].map((row) => `${row.map(csvCell).join(",")}\r\n`).join("");
}
