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
import { and, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { batches } from "@/db/batches";
import { fairnessField, fairnessValue, managerTeam, organization, person, team, user } from "@/db/schema";
import type { ImportRow } from "@/lib/people/csv";
import { newCodes } from "./pseudonyms";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type ImportChange = {
  /** Who: their name; in pseudonymous mode, the line of the file, or the name the directory gives. Never a code beside either. */
  label: string;
  line: number;
  /** From a directory, outside pseudonymous mode: the name on the list now, when it differs. */
  was?: string;
  fields: ("name" | "email" | "team" | "jobTitle" | "level" | "location" | "fairness")[];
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
  leavers: { id: string; label: string; reason?: LeaverReason }[];
  /** In pseudonymous mode only an owner may remove people who are not in the file. */
  canRemoveLeavers: boolean;
  newTeams: string[];
  /** Manager accounts to add to a team, from the manager's email column. */
  managerLinks: { team: string; manager: string }[];
  /** Notes about the manager column that didn't lead to a link. */
  managerNotes: string[];
};
/**
 * Why someone on the list isn't among the people read from a staff directory.
 * gone: they came from it and are no longer there, or their account is off.
 * moved: they are in a department that wasn't chosen. unlinked: they were
 * added by hand or from a file, and the directory doesn't have them.
 */
export type LeaverReason = "gone" | "moved" | "unlinked";
/** A row from a staff directory (Release 6) also carries the directory's own id. */
type Row = ImportRow & { directoryId?: string };
/** What the rest of the directory says, for people who aren't in the rows. */
export type DirectoryAround = {
  /** Everyone with a working account, in any department. */
  presentIds: Set<string>;
  presentEmails: Set<string>;
  /** Everyone in the chosen departments, including those who can't be brought in. */
  chosenIds: Set<string>;
};
export type ImportOptions = {
  /** Set when the rows come from a staff directory, not a file. */
  directory?: DirectoryAround;
  /** True for owners: only owners may assign managers to teams. */
  owner: boolean;
  pseudonymous: boolean;
};

export async function lockOrg(tx: Tx, orgId: string) {
  const [row] = await tx
    .select({ id: organization.id, pseudonymous: organization.pseudonymous })
    .from(organization)
    .where(eq(organization.id, orgId))
    .for("update");
  return row ?? null;
}

const lower = (s: string) => s.toLowerCase();

/** Rows from a directory that would mix up two people, named as the directory names them. */
type Conflict = { who: string; reason: string };

export async function plan(
  tx: Tx | Db,
  orgId: string,
  rows: Row[],
  opts: ImportOptions,
): Promise<ImportPlan & { conflicts: Conflict[]; internal: Internal }> {
  const [people, teams, managers] = await Promise.all([
    tx
      .select({
        id: person.id,
        name: person.name,
        email: person.email,
        code: person.code,
        teamId: person.teamId,
        jobTitle: person.jobTitle,
        level: person.level,
        location: person.location,
        directoryId: person.directoryId,
      })
      .from(person)
      .where(eq(person.orgId, orgId)),
    tx.select({ id: team.id, name: team.name }).from(team).where(eq(team.orgId, orgId)),
    tx
      .select({ id: user.id, email: user.email })
      .from(user)
      .where(and(eq(user.organizationId, orgId), eq(user.organizationRole, "manager"))),
  ]);
  const byEmail = new Map(people.map((p) => [p.email, p]));
  const byDirectoryId = new Map(people.flatMap((p) => (p.directoryId ? [[p.directoryId, p] as const] : [])));
  // Fairness values now held, person id to field id to value (only this organization's fields).
  const held = new Map<string, Record<string, string>>();
  if (rows.some((r) => Object.keys(r.fairness).length)) {
    const values = await tx
      .select({ personId: fairnessValue.personId, fieldId: fairnessValue.fieldId, value: fairnessValue.value })
      .from(fairnessValue)
      .innerJoin(fairnessField, and(eq(fairnessField.id, fairnessValue.fieldId), eq(fairnessField.orgId, orgId)));
    for (const v of values) held.set(v.personId, { ...(held.get(v.personId) ?? {}), [v.fieldId]: v.value });
  }
  const teamByName = new Map(teams.map((t) => [lower(t.name), t]));
  const teamName = new Map(teams.map((t) => [t.id, t.name]));
  // In pseudonymous mode, a code shown beside a line of the file would link it to that line's email.
  const label = (p: { name: string }, row: Row) => (opts.directory ? row.name : opts.pseudonymous ? `Line ${row.line}` : p.name);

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
  const internal: Internal = { inserts: [], updates: [], newTeams: [], links: [], quietLocations: [] };
  const conflicts: Conflict[] = [];
  const newTeamNames = new Map<string, string>();
  const teamKey = (name: string | null) => {
    if (!name) return null;
    const existing = teamByName.get(lower(name));
    if (existing) return existing.name;
    if (!newTeamNames.has(lower(name))) newTeamNames.set(lower(name), name);
    return newTeamNames.get(lower(name))!;
  };

  for (const row of rows) {
    const linked = row.directoryId ? byDirectoryId.get(row.directoryId) : undefined;
    const sameEmail = byEmail.get(row.email);
    const known = linked ?? sameEmail;
    if (linked && sameEmail && linked.id !== sameEmail.id) {
      conflicts.push({ who: row.name, reason: "Their email address changed to one that someone else on your list has, so nothing was changed." });
      continue;
    }
    if (row.directoryId && known?.directoryId && known.directoryId !== row.directoryId) {
      conflicts.push({ who: row.name, reason: "Someone on your list with this email address has a different directory record, so neither was changed." });
      continue;
    }
    if (known && row.email !== known.email && managers.some((m) => lower(m.email) === lower(known.email))) {
      // Their own 360 is matched by this email, to keep it out of the figures they see as a manager.
      conflicts.push({
        who: row.name,
        reason: "They sign in as a manager with the email address on your list, so their record wasn't changed. Invite them with the new address and remove the old account in Settings first.",
      });
      continue;
    }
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
    if (row.directoryId && !known.directoryId) internal.links.push({ id: known.id, directoryId: row.directoryId });
    const fields: ImportChange["fields"] = [];
    if (row.name !== known.name) fields.push("name");
    if (row.email !== known.email) fields.push("email");
    // A blank team or job title keeps what is there, as with a pasted list.
    const currentTeam = known.teamId ? (teamName.get(known.teamId) ?? null) : null;
    if (row.teamName && (!currentTeam || lower(currentTeam) !== lower(row.teamName))) {
      teamKey(row.teamName);
      fields.push("team");
    }
    if (row.jobTitle && row.jobTitle !== known.jobTitle) fields.push("jobTitle");
    // In pseudonymous mode a repeatable preview would show whether a guess matches what is held for a known
    // line, so these are always written, never compared.
    if (row.level && (opts.pseudonymous || row.level !== known.level)) fields.push("level");
    // From a directory they are written without a word, so that reading it again shows nothing to review.
    if (row.location && opts.pseudonymous && opts.directory) internal.quietLocations.push({ id: known.id, location: row.location });
    else if (row.location && (opts.pseudonymous || row.location !== known.location)) fields.push("location");
    const fair = Object.entries(row.fairness);
    if (fair.length && (opts.pseudonymous || fair.some(([id, v]) => held.get(known.id)?.[id] !== v))) fields.push("fairness");
    if (fields.length) {
      const was = opts.directory && !opts.pseudonymous && fields.includes("name") ? { was: known.name } : {};
      result.changes.push({ label: label(known, row), line: row.line, ...was, fields });
      internal.updates.push({ id: known.id, row, fields });
    } else result.unchanged++;
  }
  const inFile = new Set(rows.map((r) => r.email));
  const around = opts.directory;
  const missing = (p: (typeof people)[number]): { reason?: LeaverReason } | null => {
    if (!around) return inFile.has(p.email) ? null : {};
    if (!p.directoryId) return around.presentEmails.has(p.email) ? null : { reason: "unlinked" };
    if (around.chosenIds.has(p.directoryId)) return null;
    return { reason: around.presentIds.has(p.directoryId) ? "moved" : "gone" };
  };
  result.leavers = people
    .flatMap((p) => {
      const why = missing(p);
      return why ? [{ id: p.id, label: opts.pseudonymous ? "" : p.name, ...why }] : [];
    })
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
        const known = (row.directoryId && byDirectoryId.get(row.directoryId)) || byEmail.get(row.email);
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
      if (missing.size && opts.directory) {
        // Only the number: a manager may be in a department nobody chose.
        result.managerNotes.push(
          `${missing.size === 1 ? "1 manager in the directory has" : `${missing.size.toLocaleString("en")} managers in the directory have`} no manager account in Talentz. To give someone a view of their team, invite them as a manager in Settings, then come back here.`,
        );
      } else if (missing.size) {
        result.managerNotes.push(
          `${missing.size === 1 ? "This manager's email has" : `These ${missing.size} managers' emails have`} no manager account in Talentz yet: ${[...missing].sort().join(", ")}. Invite them as managers in Settings, then import again.`,
        );
      }
      if (noTeam) result.managerNotes.push(`${noTeam === 1 ? "1 person has" : `${noTeam} people have`} a manager but no team, so no team was linked.`);
    }
  }
  return { ...result, conflicts, internal };
}

type Internal = {
  inserts: Row[];
  updates: { id: string; row: Row; fields: ImportChange["fields"] }[];
  newTeams: string[];
  managerLinks?: { team: string; manager: string; userId: string }[];
  /** People already on the list, now matched to their directory entry. */
  links: { id: string; directoryId: string }[];
  /** Directory locations written without being shown as changes (pseudonymous mode). */
  quietLocations: { id: string; location: string }[];
};

/** Write fairness values from the file: only this organization's fields, only their choices (the file was checked against them). */
async function setFairness(tx: Tx, orgId: string, items: { personId: string; values: Record<string, string> }[]) {
  const wanted = items.filter((i) => Object.keys(i.values).length);
  if (!wanted.length) return;
  const fields = await tx.select({ id: fairnessField.id, choices: fairnessField.choices }).from(fairnessField).where(eq(fairnessField.orgId, orgId));
  const byId = new Map(fields.map((f) => [f.id, f.choices]));
  const rows = wanted.flatMap((i) =>
    Object.entries(i.values).flatMap(([fieldId, value]) => (byId.get(fieldId)?.includes(value) ? [{ fieldId, personId: i.personId, value }] : [])),
  );
  for (const some of batches(rows))
    await tx
      .insert(fairnessValue)
      .values(some)
      .onConflictDoUpdate({ target: [fairnessValue.fieldId, fairnessValue.personId], set: { value: sql`excluded.value` } });
}

/** What the file would change. Changes nothing. */
export async function planImport(db: Db, orgId: string, rows: ImportRow[], opts: Omit<ImportOptions, "pseudonymous">): Promise<ImportPlan | null> {
  const [org] = await db.select({ pseudonymous: organization.pseudonymous }).from(organization).where(eq(organization.id, orgId));
  if (!org) return null;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { internal: _internal, conflicts: _conflicts, ...preview } = await plan(db, orgId, rows, { ...opts, pseudonymous: org.pseudonymous });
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
    const written = await applyPlan(tx, orgId, internal, opts.removeLeavers && canRemoveLeavers ? leavers.map((l) => l.id) : []);
    return { ...written, leftAlone };
  });
}

/** Set one column for many people at once. */
async function setForPeople(tx: Tx, orgId: string, column: "directory_id" | "location", items: { id: string; value: string }[]) {
  for (let i = 0; i < items.length; i += 1000) {
    const values = sql.join(items.slice(i, i + 1000).map((v) => sql`(${v.id}::uuid, ${v.value}::text)`), sql`, `);
    await tx.execute(sql`update ${person} set ${sql.identifier(column)} = v.value from (values ${values}) as v(id, value) where ${person.id} = v.id and ${person.orgId} = ${orgId}`);
  }
}

/** Change many people at once. Only the fields named for each person are touched. */
async function updatePeople(tx: Tx, orgId: string, updates: Internal["updates"], teamId: (name: string | null) => string | null) {
  // One at a time where an address moves, so one person can take over the address another has just left, in the file's order.
  const moves = updates.filter((u) => u.fields.includes("email"));
  for (const u of moves) await tx.update(person).set({ email: u.row.email }).where(and(eq(person.id, u.id), eq(person.orgId, orgId)));
  const columns = { name: "name", jobTitle: "job_title", level: "level", location: "location", team: "team_id" } as const;
  for (const some of batches(updates)) {
    const rows = some.map(({ id, row, fields }) => ({
      id,
      name: row.name,
      job_title: row.jobTitle,
      level: row.level ?? null,
      location: row.location ?? null,
      team_id: teamId(row.teamName),
      fields,
    }));
    const set = Object.entries(columns).map(([field, column]) => {
      const c = sql.identifier(column);
      return sql`${c} = case when v.fields ? ${field} then v.${c} else ${person}.${c} end`;
    });
    await tx.execute(sql`
      update ${person} set ${sql.join(set, sql`, `)}
      from jsonb_to_recordset(${JSON.stringify(rows)}::text::jsonb) as v(id uuid, name text, job_title text, level text, location text, team_id uuid, fields jsonb)
      where ${person.id} = v.id and ${person.orgId} = ${orgId}`);
  }
}

/** Write what `plan` worked out, inside the same locked transaction, and remove the people named. */
export async function applyPlan(tx: Tx, orgId: string, internal: Internal, removeIds: string[]): Promise<Omit<ImportSummary, "leftAlone">> {
  const teamIds = new Map(
    (await tx.select({ id: team.id, name: team.name }).from(team).where(eq(team.orgId, orgId))).map((t) => [lower(t.name), t.id]),
  );
  for (const names of batches(internal.newTeams)) {
    const made = await tx.insert(team).values(names.map((name) => ({ orgId, name }))).returning({ id: team.id, name: team.name });
    for (const t of made) teamIds.set(lower(t.name), t.id);
  }
  const teamId = (name: string | null) => (name ? (teamIds.get(lower(name)) ?? null) : null);
  if (internal.inserts.length) {
    const codes = await newCodes(tx, orgId, "person", internal.inserts.length);
    const people = internal.inserts.map((r, i) => ({
      orgId,
      code: codes[i],
      name: r.name,
      email: r.email,
      jobTitle: r.jobTitle,
      level: r.level ?? null,
      location: r.location ?? null,
      teamId: teamId(r.teamName),
      directoryId: r.directoryId ?? null,
    }));
    const idOf = new Map<string, string>();
    for (const some of batches(people)) {
      const added = await tx.insert(person).values(some).returning({ id: person.id, email: person.email });
      for (const a of added) idOf.set(a.email, a.id);
    }
    await setFairness(
      tx,
      orgId,
      internal.inserts.map((r) => ({ personId: idOf.get(r.email)!, values: r.fairness })),
    );
  }
  await updatePeople(tx, orgId, internal.updates, teamId);
  await setFairness(
    tx,
    orgId,
    internal.updates.filter((u) => u.fields.includes("fairness")).map((u) => ({ personId: u.id, values: u.row.fairness })),
  );
  await setForPeople(tx, orgId, "directory_id", internal.links.map((l) => ({ id: l.id, value: l.directoryId })));
  await setForPeople(tx, orgId, "location", internal.quietLocations.map((l) => ({ id: l.id, value: l.location })));
  const links = (internal.managerLinks ?? []).flatMap((l) => {
    const id = teamId(l.team);
    return id ? [{ teamId: id, userId: l.userId }] : [];
  });
  for (const some of batches(links)) await tx.insert(managerTeam).values(some).onConflictDoNothing();
  let removed = 0;
  for (const some of batches(removeIds)) {
    const deleted = await tx
      .delete(person)
      .where(and(eq(person.orgId, orgId), inArray(person.id, some)))
      .returning({ id: person.id });
    removed += deleted.length;
  }
  return {
    added: internal.inserts.length,
    updated: internal.updates.length,
    removed,
    teamsCreated: internal.newTeams.length,
    managersLinked: links.length,
  };
}
