/**
 * Taking rows out and putting them back in random order, so neither Postgres's
 * transaction tag nor the order rows are stored in says when each was written.
 * Why, and which rows: hideSubmission in survey.ts.
 */
import { getTableName, type SQL, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { answer, invite, response } from "@/db/schema";

/** Ids for `in`, sent as one value however many there are. */
export const idList = (ids: string[]) => sql`(select value::uuid from json_array_elements_text(${JSON.stringify(ids)}::text::json))`;

type Rows = typeof invite | typeof response | typeof answer;

/** Rows pass through as one value: thousands of separate ones took many times as long. */
async function takeOut(tx: Db, table: Rows, which: SQL): Promise<string> {
  const [{ rows }] = await tx.execute<{ rows: string }>(sql`with gone as (delete from ${table} where ${which} returning *) select coalesce(json_agg(gone), '[]')::text as rows from gone`);
  return rows;
}

/** `change` sets columns, by their database names, on every row. */
async function putBack(tx: Db, table: Rows, rows: string, change: Record<string, unknown> = {}) {
  const type = sql.identifier(getTableName(table));
  await tx.execute(sql`
    insert into ${table} select whole.* from jsonb_array_elements(${rows}::text::jsonb) one,
      jsonb_populate_record(null::${type}, one.value || ${JSON.stringify(change)}::text::jsonb) whole
    order by gen_random_uuid()`);
}

export async function rewriteShuffled(tx: Db, table: Rows, which: SQL, change?: Record<string, unknown>) {
  await putBack(tx, table, await takeOut(tx, table, which), change);
}

/** Responses with all their answers. `submittedOn` gives every one the same date. */
export async function rewriteResponses(tx: Db, ids: string[], submittedOn?: string) {
  const list = idList(ids);
  // Answers first out and last in: they are deleted with their response.
  const answers = await takeOut(tx, answer, sql`${answer.responseId} in ${list}`);
  await rewriteShuffled(tx, response, sql`${response.id} in ${list}`, submittedOn ? { submitted_on: submittedOn } : {});
  await putBack(tx, answer, answers);
}
