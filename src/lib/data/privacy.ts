/** The organization's privacy settings: the contact and policy link shown in the survey notice. */
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { organization } from "@/db/schema";
import type { PrivacySettings } from "@/lib/privacy/notice";

export async function getPrivacySettings(db: Db, orgId: string): Promise<PrivacySettings> {
  const [row] = await db
    .select({ contact: organization.privacyContact, policyUrl: organization.privacyPolicyUrl })
    .from(organization)
    .where(eq(organization.id, orgId));
  return row ?? { contact: null, policyUrl: null };
}

export async function savePrivacySettings(db: Db, orgId: string, settings: PrivacySettings): Promise<boolean> {
  const updated = await db
    .update(organization)
    .set({ privacyContact: settings.contact, privacyPolicyUrl: settings.policyUrl })
    .where(eq(organization.id, orgId))
    .returning({ id: organization.id });
  return updated.length > 0;
}
