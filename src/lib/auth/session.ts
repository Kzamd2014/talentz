import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { organization, user } from "@/db/schema";
import { getAuth } from "./config";

/** Who is signed in, and the one organization every query is limited to. */
export type Practitioner = {
  userId: string;
  email: string;
  orgId: string;
  orgName: string;
  /** Owners manage colleagues and AI settings. */
  role: "owner" | "practitioner";
};

/** A signed-in manager: sees only their own teams, never the dashboard. */
export type Manager = {
  userId: string;
  email: string;
  /** Their display name; may be empty. */
  name: string;
  orgId: string;
  orgName: string;
};

export const ONLY_OWNERS = "Only an owner of your organization can do this.";

/**
 * The signed-in user, or null. Organization may not be set up yet. Looked up
 * once per page view: the layout, the title and the page all ask. React's
 * cache lasts for one render only, so signing out or a changed role takes
 * effect on the next request, and server actions always look it up afresh.
 */
export const getSignedInUser = cache(async function getSignedInUser() {
  // Read the request first: during prerendering this stops here, before any
  // database access.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;

  const [row] = await getDb()
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      orgId: user.organizationId,
      orgName: organization.name,
      role: user.organizationRole,
    })
    .from(user)
    .leftJoin(organization, eq(organization.id, user.organizationId))
    .where(eq(user.id, session.user.id));
  return row ?? null;
});

/**
 * Use at the top of every dashboard page and server action. Sends signed-out
 * visitors to sign-in, new practitioners to organization setup and managers
 * to the manager view, so a manager can't open a dashboard page or run a
 * dashboard action. A missing role (older accounts) counts as practitioner.
 */
export async function requirePractitioner(): Promise<Practitioner> {
  const signedIn = await getSignedInUser();
  if (!signedIn) redirect("/sign-in");
  if (!signedIn.orgId || !signedIn.orgName) redirect("/welcome");
  if (signedIn.role === "manager") redirect("/manager");
  return {
    userId: signedIn.id,
    email: signedIn.email,
    orgId: signedIn.orgId,
    orgName: signedIn.orgName,
    role: signedIn.role === "owner" ? "owner" : "practitioner",
  };
}

/**
 * Use at the top of every manager page and server action. Only managers pass;
 * owners and practitioners are sent to the dashboard.
 */
export async function requireManager(): Promise<Manager> {
  const signedIn = await getSignedInUser();
  if (!signedIn) redirect("/sign-in");
  if (!signedIn.orgId || !signedIn.orgName) redirect("/welcome");
  if (signedIn.role !== "manager") redirect("/dashboard");
  return { userId: signedIn.id, email: signedIn.email, name: signedIn.name, orgId: signedIn.orgId, orgName: signedIn.orgName };
}
