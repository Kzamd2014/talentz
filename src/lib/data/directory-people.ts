/**
 * Bringing people in from the connected staff directory (Release 6). It uses
 * the people import's own plan and apply steps, so its locks and its
 * pseudonymous mode rules hold. Owners only: the callers check that.
 *
 * Every review and every apply reads the directory again. Applying needs the
 * fingerprint of the preview the owner saw, so nothing they weren't shown is
 * ever written. Like the rest of the people list, this never touches survey
 * invites, responses or answers, and sends nothing to anyone.
 */
import { and, eq, isNull } from "drizzle-orm";
import type { Db } from "@/db";
import { directoryConnection, organization, user } from "@/db/schema";
import { sealText } from "@/lib/ai/crypto";
import { chooseRows, type Department, type DirectoryProblem, type DirectoryRow, listDepartments } from "@/lib/directory/rows";
import { type OpenedDirectory, openDirectory, type OpenProblem } from "./directory";
import { applyPlan, type DirectoryAround, type ImportPlan, type ImportSummary, type LeaverReason, lockOrg, plan } from "./people-import";
import { isPseudonymous } from "./pseudonyms";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type NewPerson = { email: string; name: string; teamName: string | null };
export type DirectoryPreview = Pick<ImportPlan, "unchanged" | "newTeams" | "managerLinks" | "managerNotes"> & {
  adds: NewPerson[];
  /** May be a shared mailbox or a room: added only when chosen one by one. */
  unclear: NewPerson[];
  /** On the list, but not among the people in the chosen departments. Empty in pseudonymous mode: even their order could point to a code. */
  leavers: { id: string; label: string; reason: LeaverReason }[];
  leaverCounts: Record<LeaverReason, number>;
  /** `was` is the name on the list now, when it differs. Null in pseudonymous mode. */
  changes: { label: string; was: string | null; fields: ImportPlan["changes"][number]["fields"] }[];
  /** Pseudonymous mode: office locations are written with the other changes, without saying whose differ. */
  quietLocations: boolean;
  problems: DirectoryProblem[];
  /** Chosen departments the directory no longer has. */
  goneDepartments: string[];
  /** Pseudonymous mode: people who may have left are counted, not named, and removed together or not at all. */
  pseudonymous: boolean;
};

export type DirectoryReview =
  | {
      ok: true;
      departments: Department[];
      /** The departments to bring in, or null until an owner chooses. */
      chosen: string[] | null;
      leftOut: OpenedDirectory["leftOut"];
      preview: DirectoryPreview | null;
      fingerprint: string | null;
    }
  | { ok: false; reason: OpenProblem | "none-chosen" }
  | { ok: false; reason: "too-many"; people: number; departments: Department[]; chosen: string[] };

type Worked = Awaited<ReturnType<typeof plan>>;
type Chosen = Extract<ReturnType<typeof chooseRows>, { ok: true }>;

const around = (directory: OpenedDirectory, chosen: Chosen): DirectoryAround => ({
  presentIds: new Set(directory.entries.map((e) => e.directoryId)),
  presentEmails: new Set(directory.entries.flatMap((e) => (e.email ? [e.email] : []))),
  chosenIds: chosen.chosenIds,
});

function toPreview(worked: Worked, rows: DirectoryRow[], chosen: Chosen, pseudonymous: boolean): DirectoryPreview {
  const byLine = new Map(rows.map((r) => [r.line, r]));
  const adds = worked.adds.map((a) => ({ row: byLine.get(a.line)!, person: { email: byLine.get(a.line)!.email, name: a.name, teamName: a.teamName } }));
  const leavers = worked.leavers.map(({ id, label, reason }) => ({ id, label, reason: reason! }));
  const counted = (reason: LeaverReason) => leavers.filter((l) => l.reason === reason).length;
  return {
    adds: adds.filter((a) => !a.row.unclear).map((a) => a.person),
    unclear: adds.filter((a) => a.row.unclear).map((a) => a.person),
    changes: worked.changes.map(({ label, was, fields }) => ({ label, was: was ?? null, fields })),
    unchanged: worked.unchanged,
    leavers: pseudonymous ? [] : leavers,
    leaverCounts: { gone: counted("gone"), moved: counted("moved"), unlinked: counted("unlinked") },
    quietLocations: worked.internal.quietLocations.length > 0,
    newTeams: worked.newTeams,
    managerLinks: worked.managerLinks,
    managerNotes: worked.managerNotes,
    problems: [...chosen.problems, ...worked.conflicts],
    goneDepartments: chosen.gone,
    pseudonymous,
  };
}

/** Changes when the preview, anything read for the chosen people, or who would be updated or removed does. Keyed, so it can't be used to test a guess. */
const fingerprintOf = (preview: DirectoryPreview, rows: DirectoryRow[], worked: Worked) =>
  sealText(JSON.stringify([preview, rows, worked.leavers.map((l) => [l.id, l.reason]), worked.internal.updates.map((u) => [u.id, u.row.line])]));

/** How many people changes there are, and a keyed fingerprint of which. People added by hand never count as leavers. */
function pendingOf(worked: Worked) {
  const left = worked.leavers.filter((l) => l.reason !== "unlinked");
  const { inserts, updates } = worked.internal;
  return {
    counts: { added: inserts.length, changed: updates.length, left: left.length },
    seal: sealText(JSON.stringify([inserts.map((r) => r.directoryId).sort(), updates.map((u) => [u.id, u.fields, u.row.name, u.row.email, u.row.teamName, u.row.jobTitle, u.row.location]).sort(), left.map((l) => [l.id, l.reason]).sort()])),
  };
}

const stillAs = ({ directoryOrgId, checkedAt }: OpenedDirectory) =>
  and(eq(directoryConnection.directoryOrgId, directoryOrgId), checkedAt ? eq(directoryConnection.checkedAt, checkedAt) : isNull(directoryConnection.checkedAt));

/**
 * Keep the numbers waiting for an owner, and nothing about who they are.
 * `decided`: an owner has just applied what they wanted, so the rest isn't
 * counted again until it changes. Otherwise the answer is dropped if anyone
 * looked, applied or reconnected since `directory` was read.
 */
export async function recordPending(db: Db | Tx, orgId: string, worked: Worked, now: Date, opts: { decided: true } | { directory: OpenedDirectory }) {
  const { counts, seal } = pendingOf(worked);
  const [row] = await db.select({ leftAsIs: directoryConnection.leftAsIs }).from(directoryConnection).where(eq(directoryConnection.orgId, orgId));
  const decided = "decided" in opts;
  const settled = decided || row?.leftAsIs === seal;
  await db
    .update(directoryConnection)
    .set({ checkedAt: now, problem: null, waiting: settled ? { added: 0, changed: 0, left: 0 } : counts, ...(decided ? { leftAsIs: seal } : {}) })
    .where(and(eq(directoryConnection.orgId, orgId), decided ? undefined : stillAs(opts.directory)));
}

/** What the chosen departments would change, for the daily check. Changes nothing. */
export async function workOutDirectory(db: Db, orgId: string, directory: OpenedDirectory): Promise<{ ok: true; worked: Worked } | { ok: false; reason: "too-many" | "none-chosen" }> {
  if (!directory.departments) return { ok: false, reason: "none-chosen" };
  const picked = chooseRows(directory.entries, directory.departments);
  if (!picked.ok) return { ok: false, reason: "too-many" };
  return { ok: true, worked: await plan(db, orgId, picked.rows, { owner: true, pseudonymous: await isPseudonymous(db, orgId), directory: around(directory, picked) }) };
}

/** Read the directory and show what would change. With `departments`, save that choice first. Changes no one. */
export async function reviewDirectory(db: Db, orgId: string, departments?: string[], fetcher: typeof fetch = fetch): Promise<DirectoryReview> {
  const opened = await openDirectory(db, orgId, fetcher);
  if (!opened.ok) return opened;
  const { directory } = opened;
  const available = listDepartments(directory.entries);
  let chosen = directory.departments;
  if (departments) {
    const wanted = new Set(departments.map((d) => d.toLowerCase()));
    chosen = available.filter((d) => wanted.has(d.name.toLowerCase())).map((d) => d.name);
    if (!chosen.length) return { ok: false, reason: "none-chosen" };
  }
  const base = { ok: true, departments: available, chosen, leftOut: directory.leftOut } as const;
  if (!chosen) return { ...base, preview: null, fingerprint: null };
  const picked = chooseRows(directory.entries, chosen);
  if (!picked.ok) return { ok: false, reason: "too-many", people: picked.people, departments: available, chosen };
  if (departments) {
    const saved = await db
      .update(directoryConnection)
      .set({ departments: chosen })
      .where(and(eq(directoryConnection.orgId, orgId), eq(directoryConnection.directoryOrgId, directory.directoryOrgId)))
      .returning({ orgId: directoryConnection.orgId });
    if (!saved.length) return { ok: false, reason: "not-connected" };
  }
  const [org] = await db.select({ pseudonymous: organization.pseudonymous }).from(organization).where(eq(organization.id, orgId));
  if (!org) return { ok: false, reason: "not-connected" };
  const worked = await plan(db, orgId, picked.rows, { owner: true, pseudonymous: org.pseudonymous, directory: around(directory, picked) });
  await recordPending(db, orgId, worked, new Date(), { directory });
  const preview = toPreview(worked, picked.rows, picked, org.pseudonymous);
  return { ...base, preview, fingerprint: fingerprintOf(preview, picked.rows, worked) };
}

export type DirectoryChoices = {
  /** Of the preview the owner saw. */
  fingerprint: string;
  adds: boolean;
  /** Updates to people already on the list, and in pseudonymous mode their office locations. */
  changes: boolean;
  /** Emails of unclear entries to add. */
  unclear: string[];
  /** Ids of people to remove from the list. Ignored in pseudonymous mode. */
  leavers: string[];
  /** Pseudonymous mode only: remove everyone who came from the directory and has left it. */
  allLeavers: boolean;
  managerLinks: { team: string; manager: string }[];
};

export type ApplyResult = { ok: true; summary: ImportSummary } | { ok: false; reason: OpenProblem | "too-many" | "none-chosen" | "changed" | "not-owner" };

const linkKey = (l: { team: string; manager: string }) => JSON.stringify([l.team.toLowerCase(), l.manager.toLowerCase()]);

/** Read the directory again and write only what the owner chose, if it is still what they saw. One transaction. */
export async function applyDirectory(db: Db, who: { orgId: string; userId: string }, choices: DirectoryChoices, fetcher: typeof fetch = fetch): Promise<ApplyResult> {
  const { orgId } = who;
  const opened = await openDirectory(db, orgId, fetcher);
  if (!opened.ok) return opened;
  const { directory } = opened;
  if (!directory.departments) return { ok: false, reason: "none-chosen" };
  const picked = chooseRows(directory.entries, directory.departments);
  if (!picked.ok) return { ok: false, reason: "too-many" };
  return db.transaction(async (tx): Promise<ApplyResult> => {
    const org = await lockOrg(tx, orgId);
    // Held until the end, so disconnecting waits and then clears the ids written here.
    const [still] = await tx
      .select({ id: directoryConnection.directoryOrgId })
      .from(directoryConnection)
      .where(and(eq(directoryConnection.orgId, orgId), eq(directoryConnection.provider, directory.provider), eq(directoryConnection.directoryOrgId, directory.directoryOrgId)))
      .for("update");
    if (!org || !still) return { ok: false, reason: "not-connected" };
    // Again, because reading a large directory takes a while.
    const [me] = await tx.select({ role: user.organizationRole }).from(user).where(and(eq(user.id, who.userId), eq(user.organizationId, orgId)));
    if (me?.role !== "owner") return { ok: false, reason: "not-owner" };
    const opts = { owner: true, pseudonymous: org.pseudonymous, directory: around(directory, picked) };
    const all = await plan(tx, orgId, picked.rows, opts);
    const preview = toPreview(all, picked.rows, picked, org.pseudonymous);
    if (fingerprintOf(preview, picked.rows, all) !== choices.fingerprint) return { ok: false, reason: "changed" };

    const adding = new Set(all.internal.inserts.map((r) => r.email));
    const changing = new Set(all.internal.updates.map((u) => u.row.email));
    const unclear = new Set(choices.unclear);
    const rows = picked.rows.filter((r) => {
      if (adding.has(r.email)) return r.unclear ? unclear.has(r.email) : choices.adds;
      return changing.has(r.email) ? choices.changes : true;
    });
    const { internal, leavers } = await plan(tx, orgId, rows, opts);
    if (!choices.changes) internal.quietLocations = [];
    const links = new Set(choices.managerLinks.map(linkKey));
    internal.managerLinks = internal.managerLinks?.filter((l) => links.has(linkKey(l)));
    const named = new Set(choices.leavers);
    const remove = leavers.filter((l) => (org.pseudonymous ? choices.allLeavers && l.reason === "gone" : named.has(l.id)));
    const written = await applyPlan(tx, orgId, internal, remove.map((l) => l.id));
    await recordPending(tx, orgId, await plan(tx, orgId, picked.rows, opts), new Date(), { decided: true });
    return { ok: true, summary: { ...written, leftAlone: 0 } };
  });
}
