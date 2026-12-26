/** Rows per statement. Postgres takes 65,534 values in one, and no table here has more than 20 columns. */
const BATCH = 1000;

/** Split rows for inserting or updating a few at a time. */
export function batches<T>(rows: T[], size = BATCH): T[][] {
  return Array.from({ length: Math.ceil(rows.length / size) }, (_, i) => rows.slice(i * size, (i + 1) * size));
}
