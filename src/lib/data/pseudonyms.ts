/**
 * Pseudonymous mode (V3). When an organization turns it on, people on the
 * people list and stakeholders on change maps show as codes (P-0142, S-0317)
 * on every dashboard page and in practitioner emails, owners included. Only an
 * owner can reveal one real name at a time, and each reveal goes in the
 * activity record under the code, never the name.
 *
 * The masking happens in the database readers (see `personLabel` and
 * `personEmail`), so a page can't show a name by accident. Codes are random,
 * unique within the organization, and never derived from the name or email.
 */
import { randomInt } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { activity, organization, person, stakeholder, user } from "@/db/schema";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Kind = "person" | "stakeholder";

const PREFIX: Record<Kind, string> = { person: "P-", stakeholder: "S-" };

/**
 * The name to show for a person: their code in pseudonymous mode. The query
 * must join `organization` on the person's organization.
 */
export const personLabel = sql<string>`case when ${organization.pseudonymous} then ${person.code} else ${person.name} end`;
/** A person's work email, or null in pseudonymous mode. Needs the same join. */
export const personEmail = sql<string | null>`case when ${organization.pseudonymous} then null else ${person.email} end`;
/** The name to show for a stakeholder. The query must join `organization` on the stakeholder's organization. */
export const stakeholderLabel = sql<string>`case when ${organization.pseudonymous} then ${stakeholder.code} else ${stakeholder.name} end`;

/** Pick `n` new codes not yet used in the organization. Call inside the transaction that inserts them. */
export async function newCodes(tx: Tx | Db, orgId: string, kind: Kind, n: number): Promise<string[]> {
  if (n <= 0) return [];
  const table = kind === "person" ? person : stakeholder;
  const rows = await tx.select({ code: table.code }).from(table).where(eq(table.orgId, orgId));
  const used = new Set(rows.map((r) => r.code));
  // Four digits while there is plenty of room, then wider, so picking stays quick.
  let digits = 4;
  while ((used.size + n) * 2 > 9 * 10 ** (digits - 1)) digits += 1;
  const codes: string[] = [];
  while (codes.length < n) {
    const code = PREFIX[kind] + randomInt(10 ** (digits - 1), 10 ** digits).toString();
    if (used.has(code)) continue;
    used.add(code);
    codes.push(code);
  }
  return codes;
}

export async function isPseudonymous(db: Db | Tx, orgId: string): Promise<boolean> {
  const [row] = await db.select({ on: organization.pseudonymous }).from(organization).where(eq(organization.id, orgId));
  return row?.on ?? false;
}

async function isOwner(tx: Tx, orgId: string, userId: string) {
  const [me] = await tx
    .select({ role: user.organizationRole })
    .from(user)
    .where(and(eq(user.id, userId), eq(user.organizationId, orgId)));
  return me?.role === "owner";
}

/** Turn the mode on or off. Owners only, checked in the same transaction. */
export async function setPseudonymous(db: Db, orgId: string, ownerId: string, on: boolean): Promise<"ok" | "not-owner"> {
  return db.transaction(async (tx) => {
    await tx.select({ id: organization.id }).from(organization).where(eq(organization.id, orgId)).for("update");
    if (!(await isOwner(tx, orgId, ownerId))) return "not-owner";
    await tx.update(organization).set({ pseudonymous: on }).where(eq(organization.id, orgId));
    return "ok";
  });
}

export type Revealed = { ok: true; code: string; name: string; email: string | null } | { ok: false; reason: "not-owner" | "not-found" };

/**
 * One real name, for an owner. The reveal is written to the activity record
 * (under the code, never the name) in the same transaction, so a name is never
 * shown without a record of it.
 */
export async function revealName(
  db: Db,
  orgId: string,
  owner: { userId: string; email: string },
  kind: Kind,
  id: string,
): Promise<Revealed> {
  return db.transaction(async (tx) => {
    if (!(await isOwner(tx, orgId, owner.userId))) return { ok: false, reason: "not-owner" } as const;
    let found: { code: string; name: string; email: string | null } | undefined;
    if (kind === "person") {
      [found] = await tx
        .select({ code: person.code, name: person.name, email: person.email })
        .from(person)
        .where(and(eq(person.id, id), eq(person.orgId, orgId)));
    } else {
      [found] = await tx
        .select({ code: stakeholder.code, name: stakeholder.name, email: sql<null>`null` })
        .from(stakeholder)
        .where(and(eq(stakeholder.id, id), eq(stakeholder.orgId, orgId)));
    }
    if (!found) return { ok: false, reason: "not-found" } as const;
    await tx.insert(activity).values({
      organizationId: orgId,
      userId: owner.userId,
      actorEmail: owner.email,
      action: "name_revealed",
      subject: found.code,
    });
    return { ok: true, ...found } as const;
  });
}

function escapeRegExp(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Replace each name in a piece of text with its code, ignoring case and
 * matching whole words. Used for text that was written while the mode was off,
 * such as a saved change plan whose items name stakeholders.
 */
export function swapNames(text: string, pairs: { name: string; code: string }[]): string {
  let out = text;
  // Longest first, so "Sam Lee" is swapped before "Sam".
  for (const { name, code } of [...pairs].sort((a, b) => b.name.length - a.name.length)) {
    const trimmed = name.trim();
    if (trimmed.length < 2) continue;
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trimmed)}(?![\\p{L}\\p{N}])`, "giu"), code);
  }
  return out;
}
