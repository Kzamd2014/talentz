/**
 * Change load across an organization's change projects: gathers each change's
 * dates, the groups it affects and how big it is for each (see affected-groups.ts for which groups are
 * used and which are left out on purpose). Practitioners only.
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { change } from "@/db/schema";
import { type LoadView, loadView } from "@/lib/changes/load";
import { isoDay } from "@/lib/dev-plans/check-ins";
import { affectedGroups } from "./affected-groups";

export async function getChangeLoad(db: Db, orgId: string, now = new Date()): Promise<LoadView> {
  const [changes, groups] = await Promise.all([
    db
      .select({ id: change.id, name: change.name, startDate: change.startDate, goLiveDate: change.goLiveDate })
      .from(change)
      .where(eq(change.orgId, orgId)),
    affectedGroups(db, orgId),
  ]);
  return loadView(
    changes.map((c) => ({ ...c, groups: groups.namesFor(c.id), sizes: groups.sizesFor(c.id) })),
    isoDay(now),
  );
}
