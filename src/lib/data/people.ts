/**
 * People and teams (V3). Named on purpose and kept apart from survey data:
 * nothing here reads or writes invites, responses or answers, and nothing
 * in the survey code reads these tables. Every function takes the signed-in
 * user's organization and only touches rows in it.
 */
import { getPersonFairness, listFairnessFields } from "./fairness-fields";
import { and, asc, count, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { movesForExport } from "./calibration";
import { successionForExport } from "./succession";
import { poolsForExport } from "./talent-pools";
import { placementsForExport } from "./talent-reviews";
import { cohort, cohortMember, managerTeam, organization, person, team, user } from "@/db/schema";
import type { PastedPerson } from "@/lib/people/validate";
import { type Actor, recordActivity } from "./activity";
import { plansForExport } from "./dev-plans";
import { newCodes, personEmail, personLabel } from "./pseudonyms";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type Team = { id: string; name: string; groupTags: string[]; managerIds: string[]; people: number };
/**
 * Someone on the people list as practitioners see them. In pseudonymous mode
 * `name` is their code and `email` is null (see src/lib/data/pseudonyms.ts).
 */
export type Person = {
  id: string;
  name: string;
  email: string | null;
  code: string;
  pseudonymous: boolean;
  jobTitle: string | null;
  level: string | null;
  location: string | null;
  teamId: string | null;
  teamName: string | null;
};
export type ManagerAccount = { id: string; email: string };

/** Changes to one organization's teams run one at a time, so tag and name checks hold. */
async function lockOrg(tx: Tx, orgId: string) {
  const [row] = await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("update");
  return Boolean(row);
}

export async function listTeams(db: Db, orgId: string): Promise<Team[]> {
  const teams = await db
    .select({ id: team.id, name: team.name, groupTags: team.groupTags })
    .from(team)
    .where(eq(team.orgId, orgId))
    .orderBy(asc(team.name));
  if (!teams.length) return [];
  const ids = teams.map((t) => t.id);
  const [managers, counts] = await Promise.all([
    db.select({ teamId: managerTeam.teamId, userId: managerTeam.userId }).from(managerTeam).where(inArray(managerTeam.teamId, ids)),
    db
      .select({ teamId: person.teamId, n: count() })
      .from(person)
      .where(and(eq(person.orgId, orgId), inArray(person.teamId, ids)))
      .groupBy(person.teamId),
  ]);
  return teams.map((t) => ({
    ...t,
    managerIds: managers.filter((m) => m.teamId === t.id).map((m) => m.userId),
    people: counts.find((c) => c.teamId === t.id)?.n ?? 0,
  }));
}

export async function getTeam(db: Db, orgId: string, teamId: string): Promise<Team | null> {
  return (await listTeams(db, orgId)).find((t) => t.id === teamId) ?? null;
}

/** Everyone in the organization with the manager role, for assigning to teams. */
export async function listManagers(db: Db, orgId: string): Promise<ManagerAccount[]> {
  return db
    .select({ id: user.id, email: user.email })
    .from(user)
    .where(and(eq(user.organizationId, orgId), eq(user.organizationRole, "manager")))
    .orderBy(asc(user.email));
}

export type TeamResult =
  | { ok: true; id: string }
  | { ok: false; reason: "not-found" | "name-taken" }
  | { ok: false; reason: "tag-taken"; tag: string; team: string };

/** A name or group tag already used by another team (ignoring case), or null. */
async function clash(tx: Tx, orgId: string, input: { name: string; groupTags: string[] }, exceptId?: string) {
  const others = await tx
    .select({ name: team.name, groupTags: team.groupTags })
    .from(team)
    .where(exceptId ? and(eq(team.orgId, orgId), ne(team.id, exceptId)) : eq(team.orgId, orgId));
  if (others.some((o) => o.name.toLowerCase() === input.name.toLowerCase())) return { ok: false, reason: "name-taken" } as const;
  for (const o of others) {
    const tag = input.groupTags.find((t) => o.groupTags.some((g) => g.toLowerCase() === t.toLowerCase()));
    if (tag) return { ok: false, reason: "tag-taken", tag, team: o.name } as const;
  }
  return null;
}

/** Add a team. Each survey group tag can belong to only one team. */
export async function createTeam(db: Db, orgId: string, input: { name: string; groupTags: string[] }): Promise<TeamResult> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return { ok: false, reason: "not-found" } as const;
    const refused = await clash(tx, orgId, input);
    if (refused) return refused;
    const [row] = await tx.insert(team).values({ orgId, name: input.name, groupTags: input.groupTags }).returning({ id: team.id });
    return { ok: true, id: row.id } as const;
  });
}

export async function updateTeam(db: Db, orgId: string, teamId: string, input: { name: string; groupTags: string[] }): Promise<TeamResult> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return { ok: false, reason: "not-found" } as const;
    const refused = await clash(tx, orgId, input, teamId);
    if (refused) return refused;
    const updated = await tx
      .update(team)
      .set({ name: input.name, groupTags: input.groupTags })
      .where(and(eq(team.id, teamId), eq(team.orgId, orgId)))
      .returning({ id: team.id });
    return updated.length ? ({ ok: true, id: teamId } as const) : ({ ok: false, reason: "not-found" } as const);
  });
}

/** Delete a team. Its people stay, with no team; its managers lose it. */
export async function deleteTeam(db: Db, orgId: string, teamId: string): Promise<string | null> {
  const deleted = await db
    .delete(team)
    .where(and(eq(team.id, teamId), eq(team.orgId, orgId)))
    .returning({ name: team.name });
  return deleted[0]?.name ?? null;
}

export type ManagersResult = "ok" | "not-owner" | "not-found" | "not-manager";

/**
 * Set which managers look after a team. Owners only, checked in the same
 * transaction; every id must be a manager in this organization.
 */
export async function setTeamManagers(
  db: Db,
  orgId: string,
  ownerId: string,
  teamId: string,
  managerIds: string[],
): Promise<ManagersResult> {
  const ids = [...new Set(managerIds)];
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return "not-found";
    const [me] = await tx
      .select({ role: user.organizationRole })
      .from(user)
      .where(and(eq(user.id, ownerId), eq(user.organizationId, orgId)));
    if (me?.role !== "owner") return "not-owner";
    const [found] = await tx.select({ id: team.id }).from(team).where(and(eq(team.id, teamId), eq(team.orgId, orgId)));
    if (!found) return "not-found";
    if (ids.length) {
      const managers = await tx
        .select({ id: user.id })
        .from(user)
        .where(and(inArray(user.id, ids), eq(user.organizationId, orgId), eq(user.organizationRole, "manager")));
      if (managers.length !== ids.length) return "not-manager";
    }
    await tx.delete(managerTeam).where(eq(managerTeam.teamId, teamId));
    if (ids.length) await tx.insert(managerTeam).values(ids.map((userId) => ({ userId, teamId })));
    return "ok";
  });
}

const personFields = {
  id: person.id,
  name: personLabel,
  email: personEmail,
  code: person.code,
  pseudonymous: organization.pseudonymous,
  jobTitle: person.jobTitle,
  level: person.level,
  location: person.location,
  teamId: person.teamId,
  teamName: team.name,
};

/** The people list, by name (or by code in pseudonymous mode, so the order says nothing about names). */
export async function listPeople(db: Db, orgId: string): Promise<Person[]> {
  return db
    .select(personFields)
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(eq(person.orgId, orgId))
    .orderBy(asc(personLabel), asc(person.code));
}

export async function getPerson(db: Db, orgId: string, personId: string): Promise<Person | null> {
  const [row] = await db
    .select(personFields)
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(and(eq(person.id, personId), eq(person.orgId, orgId)));
  return row ?? null;
}

export type PersonInput = { name: string; email: string; jobTitle: string | null; teamId: string | null; level?: string | null; location?: string | null };
/** For an edit: a null name or email keeps what is there (pseudonymous mode doesn't show them). */
export type PersonUpdate = { name: string | null; email: string | null; jobTitle: string | null; teamId: string | null; level?: string | null; location?: string | null };
export type PersonResult = { ok: true; id: string; code: string } | { ok: false; reason: "not-found" | "email-taken" | "no-team" };

/** True when the team is in this organization (or no team was chosen). */
async function teamInOrg(tx: Tx, orgId: string, teamId: string | null) {
  if (!teamId) return true;
  const [row] = await tx.select({ id: team.id }).from(team).where(and(eq(team.id, teamId), eq(team.orgId, orgId)));
  return Boolean(row);
}

export async function addPerson(db: Db, orgId: string, input: PersonInput): Promise<PersonResult> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return { ok: false, reason: "not-found" } as const;
    if (!(await teamInOrg(tx, orgId, input.teamId))) return { ok: false, reason: "no-team" } as const;
    const [taken] = await tx.select({ id: person.id }).from(person).where(and(eq(person.orgId, orgId), eq(person.email, input.email)));
    if (taken) return { ok: false, reason: "email-taken" } as const;
    const [code] = await newCodes(tx, orgId, "person", 1);
    const [row] = await tx.insert(person).values({ orgId, code, ...input }).returning({ id: person.id });
    return { ok: true, id: row.id, code } as const;
  });
}

export async function updatePerson(db: Db, orgId: string, personId: string, input: PersonUpdate): Promise<PersonResult> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return { ok: false, reason: "not-found" } as const;
    if (!(await teamInOrg(tx, orgId, input.teamId))) return { ok: false, reason: "no-team" } as const;
    if (input.email) {
      const [taken] = await tx
        .select({ id: person.id })
        .from(person)
        .where(and(eq(person.orgId, orgId), eq(person.email, input.email), ne(person.id, personId)));
      if (taken) return { ok: false, reason: "email-taken" } as const;
    }
    const updated = await tx
      .update(person)
      .set({
        jobTitle: input.jobTitle,
        teamId: input.teamId,
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.location !== undefined ? { location: input.location } : {}),
        ...(input.name ? { name: input.name } : {}),
        ...(input.email ? { email: input.email } : {}),
      })
      .where(and(eq(person.id, personId), eq(person.orgId, orgId)))
      .returning({ id: person.id, code: person.code });
    return updated.length ? ({ ok: true, id: personId, code: updated[0].code } as const) : ({ ok: false, reason: "not-found" } as const);
  });
}

export type PersonExport = {
  about: string;
  exportedAt: string;
  organization: string;
  person: { name: string; email: string; team: string | null; jobTitle: string | null; level: string | null; location: string | null; matchedToStaffDirectory: boolean; addedOn: string };
  /** Optional fairness fields the organization keeps, such as an age band. */
  fairnessFields: { field: string; value: string }[];
  developmentPlans: Awaited<ReturnType<typeof plansForExport>>;
  /** 360 cohorts they are in, such as a leadership program, by name. */
  cohorts: string[];
  /** Their placements in talent reviews, with notes and their manager's proposals. */
  talentReviews: Awaited<ReturnType<typeof placementsForExport>>;
  /** Moves made in calibration meetings, with the reason given. */
  calibrationMoves: Awaited<ReturnType<typeof movesForExport>>;
  /** Key roles they hold, and roles they're named as a possible successor for. */
  succession: Awaited<ReturnType<typeof successionForExport>>;
  /** Talent pools they are in, with readiness and note. */
  talentPools: Awaited<ReturnType<typeof poolsForExport>>;
};

async function fairnessForExport(db: Db, orgId: string, personId: string) {
  const fields = await listFairnessFields(db, orgId);
  const values = await getPersonFairness(db, orgId, personId);
  return fields.flatMap((f) => (values[f.id] ? [{ field: f.name, value: values[f.id] }] : []));
}

/**
 * What Talentz holds about one person on the people list, for them to have.
 * Survey answers are not included: they are anonymous and can't be traced to
 * anyone. Survey invitations are mentioned in the note, not listed, so the export
 * never hints at which surveys they were part of.
 */
export async function exportPerson(db: Db, orgId: string, personId: string, now = new Date()): Promise<PersonExport | null> {
  const [row] = await db
    .select({
      name: person.name,
      email: person.email,
      jobTitle: person.jobTitle,
      level: person.level,
      location: person.location,
      directoryId: person.directoryId,
      createdAt: person.createdAt,
      team: team.name,
      org: organization.name,
    })
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .leftJoin(team, and(eq(team.id, person.teamId), eq(team.orgId, orgId)))
    .where(and(eq(person.id, personId), eq(person.orgId, orgId)));
  if (!row) return null;
  return {
    about:
      "What Talentz holds about you on this organization's people list. Survey answers are not included: they are stored without names or email addresses, so they can't be traced to you. Your email address may also be on survey invitations, which are deleted a set time after each survey closes.",
    exportedAt: now.toISOString(),
    organization: row.org,
    person: {
      name: row.name,
      email: row.email,
      team: row.team,
      jobTitle: row.jobTitle,
      level: row.level,
      location: row.location,
      matchedToStaffDirectory: row.directoryId !== null,
      addedOn: row.createdAt.toISOString().slice(0, 10),
    },
    fairnessFields: await fairnessForExport(db, orgId, personId),
    developmentPlans: await plansForExport(db, orgId, personId),
    cohorts: (
      await db
        .select({ name: cohort.name })
        .from(cohortMember)
        .innerJoin(cohort, and(eq(cohort.id, cohortMember.cohortId), eq(cohort.orgId, orgId)))
        .where(eq(cohortMember.personId, personId))
        .orderBy(cohort.name)
    ).map((c) => c.name),
    talentReviews: await placementsForExport(db, orgId, personId),
    calibrationMoves: await movesForExport(db, orgId, personId),
    succession: await successionForExport(db, orgId, personId),
    talentPools: await poolsForExport(db, orgId, personId),
  };
}

/**
 * In pseudonymous mode a download shows the name behind a code, so, like a
 * reveal, it goes in the activity record under the code only.
 */
export async function recordPersonExport(db: Db, actor: Actor, personId: string) {
  const [row] = await db
    .select({ code: person.code, pseudonymous: organization.pseudonymous })
    .from(person)
    .innerJoin(organization, eq(organization.id, person.orgId))
    .where(and(eq(person.id, personId), eq(person.orgId, actor.orgId)));
  if (row?.pseudonymous) await recordActivity(db, actor, "person_exported", { code: row.code });
}

/** Remove someone from the people list. Returns their name, or null. */
export async function removePerson(db: Db, orgId: string, personId: string): Promise<string | null> {
  const deleted = await db
    .delete(person)
    .where(and(eq(person.id, personId), eq(person.orgId, orgId)))
    .returning({ name: person.name });
  return deleted[0]?.name ?? null;
}

export type PasteSummary = { added: number; updated: number; teamsCreated: string[]; leftAlone: number };

/**
 * Save a pasted people list in one go. A known email updates that person
 * (a blank team or job title keeps what was there); a new one adds them. Team names are matched ignoring case, and a team
 * that doesn't exist yet is created (with no survey groups).
 */
export async function pastePeople(
  db: Db,
  orgId: string,
  pasted: PastedPerson[],
  { updateKnown = true }: { updateKnown?: boolean } = {},
): Promise<PasteSummary | null> {
  return db.transaction(async (tx) => {
    if (!(await lockOrg(tx, orgId))) return null;
    const emails = pasted.map((p) => p.email);
    const existing = emails.length
      ? await tx.select({ email: person.email }).from(person).where(and(eq(person.orgId, orgId), inArray(person.email, emails)))
      : [];
    const known = new Set(existing.map((e) => e.email));
    // Without updateKnown, people already on the list are left exactly as they were.
    const people = updateKnown ? pasted : pasted.filter((p) => !known.has(p.email));
    const leftAlone = pasted.length - people.length;
    const teams = await tx.select({ id: team.id, name: team.name }).from(team).where(eq(team.orgId, orgId));
    const teamIds = new Map(teams.map((t) => [t.name.toLowerCase(), t.id]));
    const teamsCreated: string[] = [];
    for (const p of people) {
      if (!p.teamName || teamIds.has(p.teamName.toLowerCase())) continue;
      const [row] = await tx.insert(team).values({ orgId, name: p.teamName }).returning({ id: team.id });
      teamIds.set(p.teamName.toLowerCase(), row.id);
      teamsCreated.push(p.teamName);
    }
    if (people.length) {
      // A code for every row; rows that update someone keep their old code.
      const codes = await newCodes(tx, orgId, "person", people.length);
      await tx
        .insert(person)
        .values(
          people.map((p, i) => ({
            orgId,
            code: codes[i],
            name: p.name,
            email: p.email,
            jobTitle: p.jobTitle,
            teamId: p.teamName ? (teamIds.get(p.teamName.toLowerCase()) ?? null) : null,
          })),
        )
        .onConflictDoUpdate({
          target: [person.orgId, person.email],
          // A blank team or job title keeps what was there.
          set: {
            name: sql`excluded.name`,
            jobTitle: sql`coalesce(excluded.job_title, ${person.jobTitle})`,
            teamId: sql`coalesce(excluded.team_id, ${person.teamId})`,
          },
        });
    }
    const updated = people.filter((p) => known.has(p.email)).length;
    return { added: people.length - updated, updated, teamsCreated, leftAlone };
  });
}
