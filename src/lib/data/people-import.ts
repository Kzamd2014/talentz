/**
 * Importing people and teams from an HR system file (Release 4, task 2).
 *
 * planImport works out what a file would change (adds, changes, people not in
 * the file, new teams and manager links) without changing anything; the
 * practitioner sees that as a preview. applyImport works it out again inside
 * one locked transaction and applies it, so what is applied always matches
 * the data as it is at that moment. Importing the same file twice changes
 * nothing the second time.
 *
 * Like the rest of the people list, this never touches survey invites,
 * responses or answers, and sends nothing to anyone.
 */
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { managerTeam, organization, person, team, user } from "@/db/schema";
import type { ImportRow } from "@/lib/people/csv";
import { newCodes } from "./pseudonyms";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ImportChange = {
  /** Who: their name, or their code in pseudonymous mode. */
  label: string;
  line: number;
  fields: ("name" | "team" | "jobTitle")[];
};
export type ImportPlan = {
  adds: { line: number; name: string; teamName: string | null }[];
  changes: ImportChange[];
  unchanged: number;
  /** Already on the list but left as they are: only an owner can update people in pseudonymous mode. */
  leftAlone: number;
  /**
   * On the list but not in the file. Removed only if the practitioner ticks
   * the box. In pseudonymous mode only the count is given (labels are empty):
   * which codes are missing from a file would show whose emails are in it.
   */
  leavers: { id: string; label: string }[];
  /** In pseudonymous mode only an owner may remove people who are not in the file. */
  canRemoveLeavers: boolean;
  newTeams: string[];
  /** Manager accounts to add to a team, from the manager's email column. */
  managerLinks: { team: string; manager: string }[];
  /** Notes about the manager column that didn't lead to a link. */
  managerNotes: string[];
};
export type ImportOptions = {
  /** True for owners: only owners may assign managers to teams. */
  owner: boolean;
  pseudonymous: boolean;
};

async function lockOrg(tx: Tx, orgId: string) {
  const [row] = await tx
    .select({ id: organization.id, pseudonymous: organization.pseudonymous })
    .from(organization)
    .where(eq(organization.id, orgId))
    .for("update");
  return row ?? null;
}

const lower = (s: string) => s.toLowerCase();

async function plan(tx: Tx | Db, orgId: string, rows: ImportRow[], opts: ImportOptions): Promise<ImportPlan & { internal: Internal }> {
  const [people, teams, managers] = await Promise.all([
    tx
      .select({ id: person.id, name: person.name, email: person.email, code: person.code, teamId: person.teamId, jobTitle: person.jobTitle })
      .from(person)
      .where(eq(person.orgId, orgId)),
    tx.select({ id: team.id, name: team.name }).from(team).where(eq(team.orgId, orgId)),
    tx
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(and(eq(user.organizationId, orgId), eq(user.organizationRole, "manager"))),
  ]);
  const byEmail = new Map(people.map((p) => [p.email, p]));
  const teamByName = new Map(teams.map((t) => [lower(t.name), t]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  // In pseudonymous mode, a code shown beside a line of the file would link it to that line's email.
  const label = (p: { name: string }, line: number) => (opts.pseudonymous ? `Line ${line}` : p.name);

  const result: ImportPlan = {
    adds: [],
    changes: [],
    unchanged: 0,
    leftAlone: 0,
    leavers: [],
    canRemoveLeavers: !opts.pseudonymous || opts.owner,
    newTeams: [],
    managerLinks: [],
    managerNotes: [],
  };
  const internal: Internal = { inserts: [], updates: [], newTeams: [] };
  const newTeamNames = new Map<string, string>();
  const teamKey = (name: string | null) => {
    if (!name) return null;
    const existing = teamByName.get(lower(name));
    if (existing) return existing.name;
    if (!newTeamNames.has(lower(name))) newTeamNames.set(lower(name), name);
    return newTeamNames.get(lower(name))!;
  };

  for (const row of rows) {
    const known = byEmail.get(row.email);
    if (!known) {
      result.adds.push({ line: row.line, name: row.name, teamName: teamKey(row.teamName) });
      internal.inserts.push(row);
      continue;
    }
    // In pseudonymous mode, an update shows up under a code, which would link
    // that code to the email in the file: only an owner may do it.
    if (opts.pseudonymous && !opts.owner) {
      result.leftAlone++;
      continue;
    }
    const fields: ImportChange["fields"] = [];
    if (row.name !== known.name) fields.push("name");
    // A blank team or job title keeps what is there, as with a pasted list.
    const currentTeam = known.teamId ? (teamName.get(known.teamId) ?? null) : null;
    if (row.teamName && (!currentTeam || lower(currentTeam) !== lower(row.teamName))) {
      teamKey(row.teamName);
      fields.push("team");
    }
    if (row.jobTitle && row.jobTitle !== known.jobTitle) fields.push("jobTitle");
    if (fields.length) {
      result.changes.push({ label: label(known, row.line), line: row.line, fields });
      internal.updates.push({ id: known.id, row, fields });
    } else result.unchanged++;
  }
  const inFile = new Set(rows.map((r) => r.email));
  result.leavers = people
    .filter((p) => !inFile.has(p.email))
    .map((p) => ({ id: p.id, label: opts.pseudonymous ? "" : p.name }))
    .sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id));
  result.newTeams = [...newTeamNames.values()];
  internal.newTeams = result.newTeams;

  // Manager links: each team gets the manager accounts named for its people.
  const withManager = rows.filter((r) => r.managerEmail);
  if (withManager.length) {
    if (!opts.owner) {
      result.managerNotes.push("Only an owner can assign managers to teams, so the manager's email column was not used.");
    } else {
      const managerByEmail = new Map(managers.map((m) => [lower(m.email), m]));
      const existingLinks = teams.length
        ? await tx
            .select({ teamId: managerTeam.teamId, userId: managerTeam.userId })
            .from(managerTeam)
            .where(inArray(managerTeam.teamId, teams.map((t) => t.id)))
        : [];
      const linked = new Set(existingLinks.map((l) => `${l.teamId}:${l.userId}`));
      const wanted = new Map<string, { team: string; manager: string; userId: string }>();
      const missing = new Set<string>();
      let noTeam = 0;
      for (const row of withManager) {
        const manager = managerByEmail.get(row.managerEmail!);
        if (!manager) {
          missing.add(row.managerEmail!);
          continue;
        }
        // The team the person will be on after the import.
        const known = byEmail.get(row.email);
        const team = row.teamName ? teamKey(row.teamName) : known?.teamId ? (teamName.get(known.teamId) ?? null) : null;
        if (!team) {
          noTeam++;
          continue;
        }
        const existingTeam = teamByName.get(lower(team));
        if (existingTeam && linked.has(`${existingTeam.id}:${manager.id}`)) continue;
        wanted.set(`${lower(team)}:${manager.id}`, { team, manager: manager.email, userId: manager.id });
      }
      result.managerLinks = [...wanted.values()].map(({ team, manager }) => ({ team, manager }));
      internal.managerLinks = [...wanted.values()];
      if (missing.size) {
        result.managerNotes.push(
          `${missing.size === 1 ? "This manager's email has" : `These ${missing.size} managers' emails have`} no manager account in Talentz yet: ${[...missing].sort().join(", ")}. Invite them as managers in Settings, then import again.`,
        );
      }
      if (noTeam) result.managerNotes.push(`${noTeam === 1 ? "1 person has" : `${noTeam} people have`} a manager but no team, so no team was linked.`);
    }
  }
  return { ...result, internal };
}

type Internal = {
  inserts: ImportRow[];
  updates: { id: string; row: ImportRow; fields: ImportChange["fields"] }[];
  newTeams: string[];
  managerLinks?: { team: string; userId: string }[];
};

/** What the file would change. Changes nothing. */
export async function planImport(db: Db, orgId: string, rows: ImportRow[], opts: Omit<ImportOptions, "pseudonymous">): Promise<ImportPlan | null> {
  const [org] = await db.select({ pseudonymous: organization.pseudonymous }).from(organization).where(eq(organization.id, orgId));
  if (!org) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { internal: _internal, ...preview } = await plan(db, orgId, rows, { ...opts, pseudonymous: org.pseudonymous });
  // Ids are for applying only; the preview never needs them.
  return { ...preview, leavers: preview.leavers.map((l) => ({ id: "", label: l.label })) };
}

export type ImportSummary = { added: number; updated: number; removed: number; teamsCreated: number; managersLinked: number; leftAlone: number };

/**
 * Apply a file: add and update people, create teams, link managers (owners
 * only) and, if asked, remove people who are not in the file. One transaction.
 */
export async function applyImport(
  db: Db,
  orgId: string,
  rows: ImportRow[],
  opts: Omit<ImportOptions, "pseudonymous"> & { removeLeavers: boolean },
): Promise<ImportSummary | null> {
  return db.transaction(async (tx) => {
    const org = await lockOrg(tx, orgId);
    if (!org) return null;
    const { internal, leavers, leftAlone, canRemoveLeavers } = await plan(tx, orgId, rows, { owner: opts.owner, pseudonymous: org.pseudonymous });
    const teamIds = new Map(
      (await tx.select({ id: team.id, name: team.name }).from(team).where(eq(team.orgId, orgId))).map((t) => [lower(t.name), t.id]),
    );
    for (const name of internal.newTeams) {
      const [row] = await tx.insert(team).values({ orgId, name }).returning({ id: team.id });
      teamIds.set(lower(name), row.id);
    }
    const teamId = (name: string | null) => (name ? (teamIds.get(lower(name)) ?? null) : null);
    if (internal.inserts.length) {
      const codes = await newCodes(tx, orgId, "person", internal.inserts.length);
      await tx.insert(person).values(
        internal.inserts.map((r, i) => ({ orgId, code: codes[i], name: r.name, email: r.email, jobTitle: r.jobTitle, teamId: teamId(r.teamName) })),
      );
    }
    for (const u of internal.updates) {
      await tx
        .update(person)
        .set({
          ...(u.fields.includes("name") ? { name: u.row.name } : {}),
          ...(u.fields.includes("jobTitle") ? { jobTitle: u.row.jobTitle } : {}),
          ...(u.fields.includes("team") ? { teamId: teamId(u.row.teamName) } : {}),
        })
        .where(and(eq(person.id, u.id), eq(person.orgId, orgId)));
    }
    const links = (internal.managerLinks ?? []).flatMap((l) => {
      const id = teamId(l.team);
      return id ? [{ teamId: id, userId: l.userId }] : [];
    });
    if (links.length) await tx.insert(managerTeam).values(links).onConflictDoNothing();
    let removed = 0;
    if (opts.removeLeavers && canRemoveLeavers && leavers.length) {
      const deleted = await tx
        .delete(person)
        .where(and(eq(person.orgId, orgId), inArray(person.id, leavers.map((l) => l.id))))
        .returning({ id: person.id });
      removed = deleted.length;
    }
    return {
      added: internal.inserts.length,
      updated: internal.updates.length,
      removed,
      teamsCreated: internal.newTeams.length,
      managersLinked: links.length,
      leftAlone,
    };
  });
}
