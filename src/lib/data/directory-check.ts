/**
 * The daily look at each connected staff directory (Release 6). It keeps
 * numbers only and never changes a person or a team: an owner does that from
 * the review page, which reads the directory again.
 *
 * Each organization is on its own. One that fails or is slow is noted and
 * passed over, and the ones that have waited longest go first.
 */
import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { directoryConnection } from "@/db/schema";
import { isDemo } from "@/lib/demo";
import type { DirectoryProvider } from "@/lib/directory/providers";
import { type CheckProblem, getConnection, openDirectory } from "./directory";
import { recordPending, workOutDirectory } from "./directory-people";

/** A little under a day, so a daily job that starts early still runs. */
const EVERY = 20 * 3_600_000;

type Options = {
  now?: Date;
  fetcher?: typeof fetch;
  /** Directories read at the same time. */
  atOnce?: number;
  /** Start no more after this many milliseconds; the rest wait for the next run. */
  budget?: number;
  /** Tests only: look at these organizations and no others. */
  orgIds?: string[];
};

async function checkOne(db: Db, orgId: string, now: Date, fetcher: typeof fetch | undefined): Promise<CheckProblem | null> {
  const opened = await openDirectory(db, orgId, fetcher);
  if (!opened.ok) return opened.reason;
  const result = await workOutDirectory(db, orgId, opened.directory);
  if (!result.ok) return result.reason;
  await recordPending(db, orgId, result.worked, now, { directory: opened.directory });
  return null;
}

export async function checkDirectories(db: Db, { now = new Date(), fetcher, atOnce = 3, budget = 120_000, orgIds }: Options = {}): Promise<{ checked: number; failed: number }> {
  const totals = { checked: 0, failed: 0 };
  if (isDemo()) return totals;
  const due = and(
    eq(directoryConnection.status, "connected"),
    isNotNull(directoryConnection.departments),
    or(isNull(directoryConnection.checkedAt), lt(directoryConnection.checkedAt, new Date(now.getTime() - EVERY))),
  );
  const queue = await db
    .select({ orgId: directoryConnection.orgId })
    .from(directoryConnection)
    .where(and(due, orgIds ? inArray(directoryConnection.orgId, orgIds) : undefined))
    .orderBy(sql`${directoryConnection.checkedAt} asc nulls first`, asc(directoryConnection.orgId));

  const started = Date.now();
  let first = true;
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      if (!first && Date.now() - started >= budget) return;
      first = false;
      const ours = eq(directoryConnection.orgId, next.orgId);
      try {
        // Claiming it first means two servers never read the same one, and one that is cut off goes to the back of the queue.
        const claimed = await db.update(directoryConnection).set({ checkedAt: now, problem: "failed" }).where(and(ours, due)).returning({ orgId: directoryConnection.orgId });
        if (!claimed.length) continue;
        const problem = await checkOne(db, next.orgId, now, fetcher);
        if (!problem) {
          totals.checked++;
          continue;
        }
        totals.failed++;
        await db.update(directoryConnection).set({ problem }).where(and(ours, eq(directoryConnection.checkedAt, now)));
      } catch {
        // Not logged in detail: an error can repeat staff details. The claim above already says it failed.
        totals.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: atOnce }, worker));
  return totals;
}

export type DirectoryNotice = { kind: "review"; people: number } | { kind: "reconnect"; provider: DirectoryProvider };

/** What owners see on Home and People, or null when there is nothing to do. */
export async function getDirectoryNotice(db: Db, orgId: string): Promise<DirectoryNotice | null> {
  const connection = await getConnection(db, orgId);
  if (!connection) return null;
  if (connection.status === "needs_reconnect" || connection.problem === "not-admin" || connection.problem === "ended") return { kind: "reconnect", provider: connection.provider };
  const { added = 0, changed = 0, left = 0 } = connection.waiting ?? {};
  const people = added + changed + left;
  return people ? { kind: "review", people } : null;
}
