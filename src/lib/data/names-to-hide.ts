/**
 * The names an organization has written down, as one plain list, for taking
 * names out of text before it goes to the AI. Only names, never whose they are
 * or anything beside them, so survey code can use it and still know nothing
 * about the people list (people.test.ts keeps the two apart).
 */
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { person, stakeholder, user } from "@/db/schema";

/** The people list, stakeholder maps, and everyone who signs in. */
export async function namesToHide(db: Db, orgId: string): Promise<string[]> {
  const [people, mapped, users] = await Promise.all([
    db.select({ name: person.name }).from(person).where(eq(person.orgId, orgId)),
    db.select({ name: stakeholder.name, owner: stakeholder.actionOwner }).from(stakeholder).where(eq(stakeholder.orgId, orgId)),
    db.select({ name: user.name }).from(user).where(eq(user.organizationId, orgId)),
  ]);
  return [...people.map((p) => p.name), ...mapped.flatMap((s) => [s.name, s.owner ?? ""]), ...users.map((u) => u.name)].filter(Boolean);
}
