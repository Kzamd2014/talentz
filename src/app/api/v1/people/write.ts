import { and, eq, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { team } from "@/db/schema";
import { validatePersonEdit } from "@/lib/people/validate";

/** Read a person from an API body. `team` is a team name (matched ignoring case) or null for no team. */
export async function personFromBody(orgId: string, body: Record<string, unknown>, partial: boolean) {
  // Level and location only when sent, so a missing key keeps what is there. Fairness fields are never read or written here.
  const checked = validatePersonEdit({ name: body.name, email: body.email, jobTitle: body.jobTitle, level: body.level, location: body.location }, partial);
  if (!checked.ok) return { ok: false as const, error: Object.values(checked.errors).join(" ") };
  let teamId: string | null | undefined = undefined;
  if (body.team === null || body.team === "") teamId = null;
  else if (typeof body.team === "string") {
    const [row] = await getDb()
      .select({ id: team.id })
      .from(team)
      .where(and(eq(team.orgId, orgId), sql`lower(${team.name}) = lower(${body.team.trim()})`));
    if (!row) return { ok: false as const, error: `There is no team called "${body.team.slice(0, 60)}". Create it first with POST /api/v1/teams.` };
    teamId = row.id;
  } else if (body.team !== undefined) return { ok: false as const, error: "team must be a team name or null." };
  return { ok: true as const, person: checked.person, teamId };
}
