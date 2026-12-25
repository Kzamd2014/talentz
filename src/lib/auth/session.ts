import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getDb } from "@/db";
import { organization, session as sessionTable, user } from "@/db/schema";
import { mustUseCompany } from "@/lib/data/company-required";
import { problemCode } from "@/lib/sso/messages";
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
 * How long a company sign-in lasts. Short, so someone whose account is closed
 * at their organization's sign-in service loses access here by the next day.
 */
export const COMPANY_SESSION_HOURS = 24;

/** Counted from when it began, whatever Better Auth does to keep sessions alive. */
export function companySessionEnded(session: { companyOrgId?: string | null; createdAt: Date | string }, now = Date.now()): boolean {
  if (!session.companyOrgId) return false;
  const began = new Date(session.createdAt).getTime();
  return !(now - began < COMPANY_SESSION_HOURS * 3_600_000);
}

/** The signed-in user, or null. Organization may not be set up yet. */
export async function getSignedInUser() {
  const found = await whoIsSignedIn();
  return found === "company-required" ? null : found;
}

/**
 * Also says when someone is signed in, but not the way their organization
 * requires. Looked up once per page view: the layout, the title and the page
 * all ask. React's cache lasts for one render only, so signing out or a
 * changed role takes effect on the next request, and server actions always
 * look it up afresh.
 */
const whoIsSignedIn = cache(async function whoIsSignedIn() {
  // Read the request first: during prerendering this stops here, before any
  // database access.
  const requestHeaders = await headers();
  const session = await getAuth().api.getSession({ headers: requestHeaders });
  if (!session) return null;

  if (companySessionEnded(session.session)) {
    // Delete it too, so Better Auth's own addresses stop accepting it.
    await getDb().delete(sessionTable).where(eq(sessionTable.id, session.session.id));
    return null;
  }

  const [row] = await getDb()
    .select({
      id: user.id,
      email: user.email,
      name: user.name,
      orgId: user.organizationId,
      orgName: organization.name,
      role: user.organizationRole,
      mustUseCompany,
    })
    .from(user)
    .leftJoin(organization, eq(organization.id, user.organizationId))
    .where(eq(user.id, session.user.id));
  if (!row) return null;
  // A company sign-in counts only for the organization whose service it was.
  if (session.session.companyOrgId && session.session.companyOrgId !== row.orgId) return null;
  // Checked on every request, so requiring it reaches people who are already
  // signed in. The session stays, so a reload can still say why.
  const { mustUseCompany: must, ...person } = row;
  if (must && !session.session.companyOrgId) return "company-required" as const;
  return person;
});

/** The signed-in user, or off to sign-in, with a reason when there is one. */
async function signedInOrRedirect() {
  const found = await whoIsSignedIn();
  if (!found) redirect("/sign-in");
  if (found === "company-required") redirect(`/sign-in?error=${problemCode("required")}`);
  return found;
}

/**
 * Use at the top of every dashboard page and server action. Sends signed-out
 * visitors to sign-in, new practitioners to organization setup and managers
 * to the manager view, so a manager can't open a dashboard page or run a
 * dashboard action. A missing role (older accounts) counts as practitioner.
 */
export async function requirePractitioner(): Promise<Practitioner> {
  const signedIn = await signedInOrRedirect();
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
  const signedIn = await signedInOrRedirect();
  if (!signedIn.orgId || !signedIn.orgName) redirect("/welcome");
  if (signedIn.role !== "manager") redirect("/dashboard");
  return { userId: signedIn.id, email: signedIn.email, name: signedIn.name, orgId: signedIn.orgId, orgName: signedIn.orgName };
}
