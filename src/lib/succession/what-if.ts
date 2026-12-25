/**
 * Succession what-ifs: what the succession plan would look like if one person
 * left or moved into a key role. Plain counting over the plan as it stands.
 * Runs in the browser, so which person was looked at is never sent, logged or
 * saved. It says what the plan would show, never what anyone should do, and
 * has no notion of how likely a move is.
 */
import { type Bench, benchOf, type Readiness } from "./readiness";

export type PlanRole = {
  id: string;
  title: string;
  team: string | null;
  holder: { id: string; label: string; team: string | null } | null;
  successors: { personId: string; label: string; team: string | null; readiness: Readiness }[];
};

export type PlanPerson = { id: string; label: string; team: string | null };

const byText = (a: string, b: string) => a.localeCompare(b, "en");

/** Everyone in the plan, as a holder or a successor. Anyone else leaving changes nothing here. */
export function peopleInPlan(roles: PlanRole[]): PlanPerson[] {
  const people = new Map<string, PlanPerson>();
  for (const r of roles) {
    if (r.holder) people.set(r.holder.id, r.holder);
    for (const s of r.successors) people.set(s.personId, { id: s.personId, label: s.label, team: s.team });
  }
  return [...people.values()].sort((a, b) => byText(a.label, b.label) || byText(a.id, b.id));
}

export type Totals = { open: number; noReadyNow: number; noSuccessor: number };

function totals(roles: PlanRole[]): Totals {
  return {
    open: roles.filter((r) => !r.holder).length,
    noReadyNow: roles.filter((r) => benchOf(r.successors).readyNow === 0).length,
    noSuccessor: roles.filter((r) => !r.successors.length).length,
  };
}

/** Where cover is thin today, before any what-if. */
export function thinCover(roles: PlanRole[]) {
  const named = peopleInPlan(roles)
    .map((p) => ({
      ...p,
      roles: roles.flatMap((r) => r.successors.filter((s) => s.personId === p.id).map((s) => ({ id: r.id, title: r.title, readiness: s.readiness }))),
    }))
    .filter((p) => p.roles.length > 1)
    .sort((a, b) => b.roles.length - a.roles.length);
  return {
    /** People named as a successor for two or more roles. */
    severalRoles: named,
    noSuccessor: roles.filter((r) => !r.successors.length),
    onlyLater: roles.filter((r) => r.successors.length > 0 && benchOf(r.successors).readyNow === 0),
    /** Roles where a single person is the only one ready now. */
    oneReadyNow: roles.flatMap((r) => {
      const ready = r.successors.filter((s) => s.readiness === "ready_now");
      return ready.length === 1 ? [{ id: r.id, title: r.title, person: ready[0].label }] : [];
    }),
  };
}

export type Cover = {
  personId: string;
  label: string;
  readiness: Readiness;
  /** Other key roles they hold, which would open if they stepped in. */
  holds: string[];
  /** Other key roles they are named for in this what-if. */
  alsoNamedFor: string[];
};

export type RoleEffect = {
  id: string;
  title: string;
  team: string | null;
  /** opens: the person holds it now. fills: they move into it. loses: they were a named successor. */
  kind: "opens" | "fills" | "loses";
  /** For "fills": who holds the role today. The what-if doesn't guess where they would go. */
  currentHolder: string | null;
  before: Bench;
  after: Bench;
  cover: Cover[];
};

export type WhatIf = {
  person: PlanPerson;
  /** The role they move into, or null when they leave. */
  movesTo: string | null;
  effects: RoleEffect[];
  /** After a move: other roles they would still be named for. */
  stillNamedFor: string[];
  before: Totals;
  after: Totals;
};

const ORDER = { opens: 0, loses: 1, fills: 2 } as const;

/**
 * Leaving takes the person out of every role and every successor list. Moving
 * into a key role opens the roles they hold now and takes them off that role's
 * successor list; they stay named for the others.
 */
export function whatIf(roles: PlanRole[], personId: string, toRoleId: string | null): WhatIf | null {
  const who = peopleInPlan(roles).find((p) => p.id === personId);
  if (!who) return null;
  const target = toRoleId ? roles.find((r) => r.id === toRoleId) : null;
  if (toRoleId && (!target || target.holder?.id === personId)) return null;

  const after = roles.map((r): PlanRole => {
    const fills = r.id === target?.id;
    return {
      ...r,
      holder: fills ? who : r.holder?.id === personId ? null : r.holder,
      successors: !target || fills ? r.successors.filter((s) => s.personId !== personId) : r.successors,
    };
  });

  const effects = roles.flatMap((r, i): RoleEffect[] => {
    const next = after[i];
    const kind = r.id === target?.id ? "fills" : r.holder?.id === personId ? "opens" : next.successors.length < r.successors.length ? "loses" : null;
    if (!kind) return [];
    return [
      {
        id: r.id,
        title: r.title,
        team: r.team,
        kind,
        currentHolder: kind === "fills" ? (r.holder?.label ?? null) : null,
        before: benchOf(r.successors),
        after: benchOf(next.successors),
        cover: next.successors.map((s) => ({
          personId: s.personId,
          label: s.label,
          readiness: s.readiness,
          holds: after.filter((o) => o.id !== r.id && o.holder?.id === s.personId).map((o) => o.title),
          alsoNamedFor: after.filter((o) => o.id !== r.id && o.successors.some((x) => x.personId === s.personId)).map((o) => o.title),
        })),
      },
    ];
  });

  return {
    person: who,
    movesTo: target?.title ?? null,
    effects: effects.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || byText(a.title, b.title)),
    stillNamedFor: target ? after.filter((r) => r.successors.some((s) => s.personId === personId)).map((r) => r.title) : [],
    before: totals(roles),
    after: totals(after),
  };
}

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** One line on what the change would do, for the top of the result. */
export function whatIfSummary(w: WhatIf): string {
  const opens = w.effects.filter((e) => e.kind === "opens").length;
  const lost = w.effects.filter((e) => e.before.readyNow > 0 && e.after.readyNow === 0).length;
  const fewer = w.effects.filter((e) => e.kind === "loses" && !(e.before.readyNow > 0 && e.after.readyNow === 0)).length;
  const parts = [
    opens ? `${count(opens, "key role", "key roles")} would open` : null,
    lost ? `${count(lost, "role", "roles")} would no longer have anyone ready now` : null,
    fewer ? `${count(fewer, opens || lost ? "other role" : "role", opens || lost ? "other roles" : "roles")} would have one fewer successor` : null,
  ].filter((p) => p !== null);
  const lead = w.movesTo ? `If ${w.person.label} moved into ${w.movesTo}` : `If ${w.person.label} left`;
  if (!parts.length) return `${lead}, no other key role would open or lose cover.`;
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : parts[0];
  return `${lead}: ${list}.`;
}

/** What a role would look like, in a sentence. */
export function effectSentence(e: RoleEffect): string {
  const cover = !e.cover.length
    ? "No successor would be named."
    : e.after.readyNow
      ? `${count(e.after.readyNow, "successor", "successors")} ready now.`
      : e.before.readyNow
        ? "No one would be ready now."
        : "As today, no one is ready now.";
  if (e.kind === "opens") return `This role would be open. ${cover}`;
  if (e.kind === "fills") {
    const now = e.currentHolder ? `${e.currentHolder} holds this role today; the what-if doesn't assume where they go.` : "This role is open today and would be filled.";
    return `${now} ${cover}`;
  }
  return `This role would lose a named successor. ${cover}`;
}
