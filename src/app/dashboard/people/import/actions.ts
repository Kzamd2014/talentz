"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { applyImport, type ImportPlan, type ImportSummary, planImport } from "@/lib/data/people-import";
import {
  type ColumnMap,
  guessColumns,
  type ImportField,
  type ImportProblem,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseCsv,
  readColumnMap,
  readImportRows,
} from "@/lib/people/csv";

export type PreviewState =
  | { ok: false; error: string }
  | { ok: true; header: string[]; map: ColumnMap; plan: ImportPlan; problems: ImportProblem[]; rows: number };

function read(csv: unknown, rawMap: Partial<Record<ImportField, unknown>> | null) {
  if (typeof csv !== "string" || !csv.trim()) return { error: "Choose a CSV file with a header row and one person on each line." } as const;
  if (csv.length > MAX_IMPORT_BYTES) return { error: "That file is too big. Import up to 5,000 people at a time." } as const;
  const rows = parseCsv(csv);
  if (rows.length < 2) return { error: "That file has no one in it. It needs a header row, then one person on each line." } as const;
  if (rows.length - 1 > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS.toLocaleString("en")} people at a time.` } as const;
  const header = rows[0].map((h, i) => h || `Column ${i + 1}`);
  const map = rawMap ? readColumnMap(rawMap, header.length) : guessColumns(header);
  if (!map) return { error: "Choose columns from the file. Reload the page and try again." } as const;
  if (map.name === null || map.email === null) return { header, map, error: "Choose which columns hold each person's name and work email." } as const;
  const { people, problems } = readImportRows(rows, map);
  return { header, map, people, problems, rows: rows.length - 1 } as const;
}

/** What importing the file would change, with the columns matched as given (or guessed). Changes nothing. */
export async function previewImportAction(csv: string, rawMap: Partial<Record<ImportField, unknown>> | null): Promise<PreviewState & { header?: string[]; map?: ColumnMap }> {
  const practitioner = await requirePractitioner();
  const checked = read(csv, rawMap);
  if ("error" in checked) return { ok: false, error: checked.error!, header: "header" in checked ? checked.header : undefined, map: "map" in checked ? checked.map : undefined };
  const plan = await planImport(getDb(), practitioner.orgId, checked.people, { owner: practitioner.role === "owner" });
  if (!plan) return { ok: false, error: "Your organization could not be found. Reload the page." };
  return { ok: true, header: checked.header, map: checked.map, plan, problems: checked.problems, rows: checked.rows };
}

export type ImportState = { ok: true; summary: ImportSummary } | { ok: false; error: string };

/** Apply the file. Works out the changes again at this moment, in one transaction. */
export async function applyImportAction(csv: string, rawMap: Partial<Record<ImportField, unknown>>, removeLeavers: boolean): Promise<ImportState> {
  const practitioner = await requirePractitioner();
  const checked = read(csv, rawMap);
  if ("error" in checked) return { ok: false, error: checked.error! };
  const summary = await applyImport(getDb(), practitioner.orgId, checked.people, {
    owner: practitioner.role === "owner",
    removeLeavers: removeLeavers === true,
  });
  if (!summary) return { ok: false, error: "Your organization could not be found. Reload the page." };
  await recordActivity(getDb(), practitioner, "people_imported", {
    text: `${summary.added} added, ${summary.updated} updated, ${summary.removed} removed`,
  });
  revalidatePath("/dashboard/people");
  return { ok: true, summary };
}
