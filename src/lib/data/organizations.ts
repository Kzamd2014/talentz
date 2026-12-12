import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { organization, user } from "@/db/schema";

export const ORG_NAME_MAX = 120;

/** Clean up an organization name typed by a practitioner, or return null if unusable. */
export function cleanOrgName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name || name.length > ORG_NAME_MAX) return null;
  return name;
}

/**
 * Create an organization and make the practitioner its owner. Does nothing if
 * they already belong to one (one organization per person).
 * Returns the practitioner's organization id.
 */
export async function createOrganizationForUser(
  db: Db,
  userId: string,
  name: string,
): Promise<string> {
  return db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ orgId: user.organizationId })
      .from(user)
      .where(eq(user.id, userId))
      .for("update");
    if (!existing) throw new Error("User not found");
    if (existing.orgId) return existing.orgId;

    const [org] = await tx.insert(organization).values({ name }).returning();
    await tx
      .update(user)
      .set({ organizationId: org.id, organizationRole: "owner", updatedAt: new Date() })
      .where(and(eq(user.id, userId), isNull(user.organizationId)));
    return org.id;
  });
}
