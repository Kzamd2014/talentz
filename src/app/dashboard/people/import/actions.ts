"use server";

import { revalidatePath } from "next/cache";
import { getDb } from "@/db";
import { requirePractitioner } from "@/lib/auth/session";
import { recordActivity } from "@/lib/data/activity";
import { listFairnessFields } from "@/lib/data/fairness-fields";
import { applyImport, type ImportPlan, type ImportSummary, planImport } from "@/lib/data/people-import";
import {
  type ColumnMap,
  type FairnessColumn,
  guessColumns,
  type ImportField,
  type ImportProblem,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  parseCsv,
  readColumnMap,
  readImportRows,
} from "@/lib/people/csv";

/** Each owner-made fairness field and the column it's matched to (null when not in the file). */
export type FairnessMatch = { id: string; name: string; column: number | null };

export type PreviewState =
  | { ok: false; error: string }
  | { ok: true; header: string[]; map: ColumnMap; fairness: FairnessMatch[]; plan: ImportPlan; problems: ImportProblem[]; rows: number };

type RawMap = Partial<Record<ImportField | `fairness:${string}`, unknown>>;

async function read(orgId: string, csv: unknown, rawMap: RawMap | null) {
  if (typeof csv !== "string" || !csv.trim()) return { error: "Choose a CSV file with a header row and one person on each line." } as const;
  if (csv.length > MAX_IMPORT_BYTES) return { error: "That file is too big. Import up to 20,000 people at a time." } as const;
  const rows = parseCsv(csv);
  if (rows.length < 2) return { error: "That file has no one in it. It needs a header row, then one person on each line." } as const;
  if (rows.length - 1 > MAX_IMPORT_ROWS) return { error: `Import up to ${MAX_IMPORT_ROWS.toLocaleString("en")} people at a time.` } as const;
  const header = rows[0].map((h, i) => h || `Column ${i + 1}`);
  const map = rawMap ? readColumnMap(rawMap, header.length) : guessColumns(header);
  if (!map) return { error: "Choose columns from the file. Reload the page and try again." } as const;
  if (map.name === null || map.email === null) return { header, map, error: "Choose which columns hold each person's name and work email." } as const;
  // Fairness fields: matched by the field's own name in the header, or as chosen.
  const fields = await listFairnessFields(getDb(), orgId);
  const fairness: FairnessColumn[] = [];
  for (const f of fields) {
    let column: number | null = null;
    if (rawMap) {
      const value = rawMap[`fairness:${f.id}`];
      if (value !== "" && value !== undefined && value !== null) {
        const n = Number(value);
        if (!Number.isInteger(n) || n < 0 || n >= header.length) return { error: "Choose columns from the file. Reload the page and try again." } as const;
        column = n;
      }
    } else {
      const i = header.findIndex((h) => h.trim().toLowerCase() === f.name.toLowerCase());
      column = i >= 0 ? i : null;
    }
    fairness.push({ ...f, column });
  }
  const { people, problems } = readImportRows(rows, map, fairness);
  return { header, map, fairness: fairness.map(({ id, name, column }) => ({ id, name, column })), people, problems, rows: rows.length - 1 } as const;
}

/**
 * The file's text, inside an object on purpose: React refuses a call whose plain
 * text values add up to more than a million characters, about 9,000 people.
 */
export type ImportText = { csv: string };

/** What importing the file would change, with the columns matched as given (or guessed). Changes nothing. */
export async function previewImportAction(file: ImportText, rawMap: RawMap | null): Promise<PreviewState & { header?: string[]; map?: ColumnMap }> {
  const practitioner = await requirePractitioner();
  const checked = await read(practitioner.orgId, file?.csv, rawMap);
  if ("error" in checked) return { ok: false, error: checked.error!, header: "header" in checked ? checked.header : undefined, map: "map" in checked ? checked.map : undefined };
  const plan = await planImport(getDb(), practitioner.orgId, checked.people, { owner: practitioner.role === "owner" });
  if (!plan) return { ok: false, error: "Your organization could not be found. Reload the page." };
  return { ok: true, header: checked.header, map: checked.map, fairness: checked.fairness, plan, problems: checked.problems, rows: checked.rows };
}

export type ImportState = { ok: true; summary: ImportSummary } | { ok: false; error: string };

/** Apply the file. Works out the changes again at this moment, in one transaction. */
export async function applyImportAction(file: ImportText, rawMap: RawMap, removeLeavers: boolean): Promise<ImportState> {
  const practitioner = await requirePractitioner();
  const checked = await read(practitioner.orgId, file?.csv, rawMap);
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
