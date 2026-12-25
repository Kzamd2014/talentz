/** Connecting the demo's made-up staff directory. Demo mode only, and never a call to anyone outside. */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { directoryConnection, person } from "@/db/schema";
import { encryptSecret } from "@/lib/ai/crypto";
import { isDemo } from "@/lib/demo";
import { DEMO_DIRECTORY, demoDirectoryIds } from "@/lib/directory/demo";
import { lockOrg } from "./people-import";

/** False outside demo mode, or when something is connected already. */
export async function connectDemoDirectory(db: Db, who: { orgId: string; userId: string }): Promise<boolean> {
  if (!isDemo()) return false;
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, who.orgId))) return false;
    const made = await tx
      .insert(directoryConnection)
      .values({ orgId: who.orgId, provider: "microsoft", directoryOrgId: DEMO_DIRECTORY, refreshTokenEncrypted: encryptSecret("demo"), connectedBy: who.userId })
      .onConflictDoNothing()
      .returning({ orgId: directoryConnection.orgId });
    if (!made.length) return false;
    // Matched as if people had come from it before, so a changed email and a leaver can show.
    for (const [email, directoryId] of demoDirectoryIds) {
      await tx.update(person).set({ directoryId }).where(and(eq(person.orgId, who.orgId), eq(person.email, email)));
    }
    return true;
  });
}
