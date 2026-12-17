/**
 * The open API, version 1 (Release 4, task 2). Documented in docs/openapi.yaml
 * and docs/api.md.
 *
 * Every route handler under src/app/api/v1 starts with `return withApiKey(...)`
 * (checked by src/test/role-checks.test.ts), which checks the key, its scope
 * and the rate limit, and writes the call to the activity record.
 *
 * What the API never returns: survey invites or their emails, rater lists,
 * responses, answers or word-for-word comments. Results come only for surveys
 * that have stopped taking answers, through getResults and the share-link
 * figures, so the 5-response floor, the subtraction rule and "themes, never
 * comments" hold exactly as in the app. In pseudonymous mode people come back
 * as codes, with no name or email.
 */
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { assessment, organization, person, team } from "@/db/schema";
import { type ApiCaller, authenticateApiKey, recordApiCall } from "@/lib/data/api-keys";
import { getResults } from "@/lib/data/results";
import { sharedFigures } from "@/lib/data/shares";
import { personEmail, personLabel } from "@/lib/data/pseudonyms";

export type Scope = "read" | "write";

export function apiError(status: number, error: string) {
  return Response.json({ error }, { status, headers: { "cache-control": "no-store" } });
}

export function apiJson(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "no-store" } });
}

/** Check the key, then run the handler for its organization. */
export async function withApiKey(request: Request, scope: Scope, handler: (caller: ApiCaller) => Promise<Response>): Promise<Response> {
  // Never prerendered at build time: every call needs its key checked.
  await connection();
  const db = getDb();
  const auth = await authenticateApiKey(db, request.headers.get("authorization"));
  if (!auth.ok) return apiError(auth.status, auth.error);
  const { caller } = auth;
  const path = new URL(request.url).pathname;
  await recordApiCall(db, caller, `${request.method} ${path}`);
  if (scope === "write" && caller.scope !== "read_write") return apiError(403, "This API key is read-only.");
  try {
    return await handler(caller);
  } catch (error) {
    console.error("API error", error instanceof Error ? error.message : error);
    return apiError(500, "Something went wrong.");
  }
}

/** Read a JSON body of at most 100 KB, or null. */
export async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 100_000) return null;
  try {
    const value = JSON.parse(text);
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

export function paging(request: Request) {
  const params = new URL(request.url).searchParams;
  const limit = Math.min(Math.max(Number.parseInt(params.get("limit") ?? "500", 10) || 500, 1), 1000);
  const offset = Math.max(Number.parseInt(params.get("offset") ?? "0", 10) || 0, 0);
  return { limit, offset };
}

// --- People and teams ---------------------------------------------------------

/** A person as the API shows them. In pseudonymous mode `name` is the code and `email` is null. */
export async function apiPeople(orgId: string, { limit, offset }: { limit: number; offset: number }, personId?: string) {
  return getDb()
    .select({
      id: person.id,
      code: person.code,
      name: personLabel,
      email: personEmail,
      jobTitle: person.jobTitle,
      teamId: person.teamId,
      team: team.name,
    })
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(personId ? and(eq(person.orgId, orgId), eq(person.id, personId)) : eq(person.orgId, orgId))
    .orderBy(asc(person.code))
    .limit(limit)
    .offset(offset);
}

export async function apiTeams(orgId: string) {
  return getDb()
    .select({
      id: team.id,
      name: team.name,
      groupTags: team.groupTags,
      people: sql<number>`(select count(*) from "person" p where p."team_id" = "team"."id")`.mapWith(Number),
    })
    .from(team)
    .where(eq(team.orgId, orgId))
    .orderBy(asc(team.name));
}

// --- Assessments ----------------------------------------------------------------

const finished = (a: { status: string; closeAt: Date | null }, now = new Date()) =>
  a.status === "closed" || (a.status === "open" && a.closeAt !== null && a.closeAt <= now);

/** Assessments with their state. No response counts: those come with results, once a survey has finished. */
export async function apiAssessments(orgId: string) {
  const rows = await getDb()
    .select({ id: assessment.id, name: assessment.name, status: assessment.status, round: assessment.round, closeAt: assessment.closeAt, createdAt: assessment.createdAt })
    .from(assessment)
    // 360s are left out: they have their own rules and are never read through the survey endpoints.
    .where(and(eq(assessment.orgId, orgId), eq(assessment.kind, "survey")))
    .orderBy(desc(assessment.createdAt), asc(assessment.name));
  return rows.map((a) => ({ ...a, finished: finished(a) }));
}

/**
 * An assessment's results, as a share link shows them. Only once the survey
 * has stopped taking answers, so repeated calls can't be compared to work out
 * the latest person's answers.
 */
export async function apiResults(orgId: string, assessmentId: string) {
  const db = getDb();
  const [row] = await db
    .select({ status: assessment.status, closeAt: assessment.closeAt, round: assessment.round })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.id, assessmentId)));
  if (!row) return { state: "not-found" as const };
  if (!finished(row)) return { state: "open" as const };
  const results = await getResults(db, orgId, assessmentId);
  if (results.state === "not-found") return { state: "not-found" as const };
  if (results.state === "locked") return { state: "locked" as const, needed: results.needed };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { summary: _summary, ...figures } = await sharedFigures(db, orgId, assessmentId, row.round, results);
  return { state: "ready" as const, frozenAt: results.frozenAt ?? null, ...figures };
}
