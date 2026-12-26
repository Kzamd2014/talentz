/**
 * Sample data: an engagement pulse with responses, comments and a saved
 * action plan, loaded into an organization. Used by the seed script and by
 * the demo site's "Try the demo".
 */
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq } from "drizzle-orm";
import { createAssessment } from "../lib/data/builder";
import { createMeasure, recordValues } from "../lib/data/adoption";
import { getChangePlan, saveChangePlan } from "../lib/data/change-plan";
import { attachAssessment, createChange } from "../lib/data/changes";
import { createStakeholder, updateStakeholder } from "../lib/data/stakeholders";
import { newCodes } from "../lib/data/pseudonyms";
import { getPlan, savePlan } from "../lib/data/plan";
import { addDays, isoDay, nextCheckIn } from "../lib/dev-plans/check-ins";
import type { Db } from "./index";
import {
  answer,
  assessment,
  competency,
  devAction,
  devCheckIn,
  devCheckInLevel,
  devGoal,
  devNote,
  devPlan,
  changePlan,
  change,
  invite,
  managerTeam,
  person,
  team,
  user,
  item,
  response,
  stakeholderMove,
  template,
} from "./schema";
import {
  sampleAdoption,
  sampleAssessmentName,
  sampleChange,
  sampleComments,
  sampleManager,
  samplePlan,
  samplePrivatePlan,
  sampleTeams,
  sampleReadinessComments,
  sampleReadinessGroups,
  sampleReadinessRounds,
  sampleReadinessTemplateKey,
  sampleRespondents,
  sampleStakeholders,
  sampleTemplateKey,
  typicalScores,
} from "./sample-data";

/** Small deterministic random generator so the sample data is the same every run. */
export function seededRandom(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

/** Sample actions part-way through: one done, one late, one under way and the rest to come. */
function underWay<T extends { due?: string }>(items: T[]) {
  const steps = [
    { inDays: -10, status: "done" },
    { inDays: -3, status: "in_progress" },
    { inDays: 9, status: "in_progress" },
    { inDays: 30, status: "not_started" },
  ] as const;
  const today = isoDay(new Date());
  return items.map((item, n) => {
    const step = steps[n];
    return step ? { ...item, due: item.due ?? addDays(today, step.inDays), status: step.status } : item;
  });
}

/** Add the sample assessment to an organization. Bundled templates must be loaded. Returns its id. */
export async function loadSampleAssessment(
  db: Db,
  orgId: string,
  random = seededRandom(42),
  /** Without it, the report shows the drafted plan and nothing lands on the Actions page. */
  withPlan = true,
): Promise<string> {
  const [pulse] = await db
    .select()
    .from(template)
    .where(eq(template.key, sampleTemplateKey));
  const assessmentId = await createAssessment(
    db,
    orgId,
    pulse.id,
    sampleAssessmentName,
  );
  if (!assessmentId) throw new Error("Could not create the sample assessment.");
  await db
    .update(assessment)
    .set({ status: "open" })
    .where(eq(assessment.id, assessmentId));

  // Invites. Only token hashes are stored; the sample tokens are thrown away.
  await db.insert(invite).values(
    sampleRespondents.map((person) => ({
      assessmentId,
      email: person.email,
      groupTag: person.group,
      tokenHash: createHash("sha256").update(randomBytes(32)).digest("hex"),
      sentAt: new Date(),
      used: person.responded,
    })),
  );

  // Responses, with no link back to the invites above.
  await addSampleResponses(
    db,
    assessmentId,
    sampleRespondents.filter((p) => p.responded).map((p) => p.group),
    typicalScores,
    sampleComments,
    random,
  );

  if (!withPlan) return assessmentId;
  // Save the drafted action plan so it shows in the report.
  const plan = await getPlan(db, orgId, assessmentId);
  if (plan.state === "ready")
    await savePlan(db, orgId, assessmentId, { items: underWay(plan.plan.items) });
  return assessmentId;
}

/** Submitted responses, one per group tag, rated around each theme's typical score. */
export async function addSampleResponses(
  db: Db,
  assessmentId: string,
  groups: (string | null)[],
  scores: Record<string, number>,
  comments: string[][],
  random: () => number,
) {
  const ratingItems = await db
    .select({ id: item.id, theme: competency.name })
    .from(item)
    .innerJoin(competency, eq(competency.id, item.competencyId))
    .where(and(eq(item.assessmentId, assessmentId), eq(item.type, "rating")))
    .orderBy(asc(item.position));
  const commentItems = await db
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.assessmentId, assessmentId), eq(item.type, "comment")))
    .orderBy(asc(item.position));

  const today = new Date().toISOString().slice(0, 10);
  if (!groups.length) return;
  const rows = await db
    .insert(response)
    .values(groups.map((group) => ({ assessmentId, groupTag: group, submittedOn: today })))
    .returning({ id: response.id });
  await db.insert(answer).values(
    rows.flatMap((responseRow, index) => [
      ...ratingItems.map(({ id, theme }) => {
        const dontKnow = random() < 0.05;
        const bias = scores[theme] ?? 3;
        const rating = Math.min(
          5,
          Math.max(1, Math.round(bias + (random() - 0.5) * 2.4)),
        );
        return {
          responseId: responseRow.id,
          itemId: id,
          rating: dontKnow ? null : rating,
          dontKnow,
        };
      }),
      ...commentItems.map(({ id }, q) => ({
        responseId: responseRow.id,
        itemId: id,
        comment: comments[q][index % comments[q].length],
      })),
    ]),
  );
}

/**
 * Add the sample change: a readiness baseline (closed) and mid-point (open),
 * both past the floor, so the readiness view shows movement. Returns the change id.
 */
export async function loadSampleChange(
  db: Db,
  orgId: string,
  random = seededRandom(7),
): Promise<string> {
  const [readiness] = await db
    .select()
    .from(template)
    .where(eq(template.key, sampleReadinessTemplateKey));
  const changeId = await createChange(db, orgId, sampleChange);
  for (const round of sampleReadinessRounds) {
    const assessmentId = await createAssessment(
      db,
      orgId,
      readiness.id,
      round.name,
    );
    if (!assessmentId)
      throw new Error("Could not create a sample readiness round.");
    if (
      !(await attachAssessment(db, orgId, changeId, assessmentId, round.label))
    )
      throw new Error("Could not add a sample round to the change.");
    await db
      .update(assessment)
      .set({ status: "open", createdAt: new Date(`${round.createdOn}T09:00:00Z`) })
      .where(eq(assessment.id, assessmentId));
    await addSampleResponses(
      db,
      assessmentId,
      sampleReadinessGroups,
      round.scores,
      sampleReadinessComments,
      random,
    );
    if (round.status === "closed")
      await db
        .update(assessment)
        .set({ status: "closed" })
        .where(eq(assessment.id, assessmentId));
  }

  // The stakeholder map, with one move a month ago.
  const monthAgo = new Date(Date.now() - 30 * 86_400_000);
  for (const { was, ...person } of sampleStakeholders) {
    const now = { ...person, notes: null };
    const id = await createStakeholder(db, orgId, changeId, was ? { ...now, ...was } : now);
    if (!id) throw new Error("Could not add a sample stakeholder.");
    if (was) {
      await db.update(stakeholderMove).set({ recordedAt: monthAgo }).where(eq(stakeholderMove.stakeholderId, id));
      await updateStakeholder(db, orgId, changeId, id, now);
    }
  }

  // Two adoption measures with monthly values.
  for (const { values, ...measure } of sampleAdoption) {
    const measureId = await createMeasure(db, orgId, changeId, measure);
    if (!measureId) throw new Error("Could not add a sample adoption measure.");
    await recordValues(db, orgId, changeId, measureId, values);
  }

  // Save the drafted change plan so it shows in the change report.
  const plan = await getChangePlan(db, orgId, changeId);
  if (plan) await saveChangePlan(db, orgId, changeId, { items: underWay(plan.plan.items) });
  return changeId;
}

type SamplePlan = typeof samplePlan | typeof samplePrivatePlan;

/**
 * Add the sample person with a development plan, two check-ins and visible
 * progress. Returns the plan id. With `teamId`, the person is on that team;
 * with `shared`, they have read the notice and share the plan with their manager.
 */
export async function loadSamplePlan(
  db: Db,
  orgId: string,
  now = new Date(),
  opts: { teamId?: string | null; shared?: boolean; sample?: SamplePlan } = {},
): Promise<string> {
  const sample = opts.sample ?? samplePlan;
  const today = isoDay(now);
  const on = (days: number) => addDays(today, days);
  const [code] = await newCodes(db, orgId, "person", 1);
  const [who] = await db
    .insert(person)
    .values({ orgId, code, ...sample.person, teamId: opts.teamId ?? null })
    .returning({ id: person.id });
  const lastCheckIn = on(-Math.min(...sample.checkIns.map((c) => c.daysAgo)));
  const reviewOn = on(sample.reviewInDays);
  const [plan] = await db
    .insert(devPlan)
    .values({
      orgId,
      personId: who.id,
      title: sample.title,
      reviewOn,
      checkInRhythm: "monthly",
      nextCheckInOn: nextCheckIn({ rhythm: "monthly", since: lastCheckIn, reviewOn, lastHeldOn: lastCheckIn }),
      createdAt: new Date(`${on(-sample.startedDaysAgo)}T09:00:00Z`),
      ...(opts.shared
        ? { noticeAcceptedAt: now, noticeAcceptedVia: "copy", sharedWithManager: true, sharedTeamId: opts.teamId ?? null, sharingChangedAt: now }
        : {}),
    })
    .returning({ id: devPlan.id });
  const goalIds: string[] = [];
  for (const [position, { actions, ...goal }] of sample.goals.entries()) {
    const [g] = await db.insert(devGoal).values({ planId: plan.id, ...goal, position }).returning({ id: devGoal.id });
    goalIds.push(g.id);
    await db.insert(devAction).values(
      actions.map(({ dueInDays, ...a }, n) => ({ goalId: g.id, ...a, dueOn: on(dueInDays), position: n })),
    );
  }
  for (const c of sample.checkIns) {
    const [row] = await db.insert(devCheckIn).values({ planId: plan.id, heldOn: on(-c.daysAgo), note: c.note }).returning({ id: devCheckIn.id });
    await db.insert(devCheckInLevel).values(goalIds.map((goalId, n) => ({ checkInId: row.id, goalId, level: c.levels[n] })));
  }
  return plan.id;
}

/**
 * Add teams for the survey groups, a manager for Operations and two
 * development plans on that team: Jordan's, shared with the manager, and
 * Priya's, not shared. The manager is an existing user (the demo visitor
 * trying the manager view), or with "sample-account" a sample manager account
 * made (or reused) with the sample email, so they can sign in locally through
 * Mailpit; with neither, the team has no manager. Also names the manager as
 * owner of one action in the change plan. Returns the manager's user id.
 */
export async function loadSampleTeams(
  db: Db,
  orgId: string,
  opts: { manager?: { userId: string } | "sample-account"; now?: Date } = {},
): Promise<string | null> {
  const now = opts.now ?? new Date();
  const teamIds = new Map<string, string>();
  for (const t of sampleTeams) {
    const [row] = await db.insert(team).values({ orgId, name: t.name, groupTags: [...t.groupTags] }).returning({ id: team.id });
    teamIds.set(t.name, row.id);
  }
  const opsId = teamIds.get(sampleManager.team)!;

  let managerId: string | null = null;
  if (typeof opts.manager === "object") {
    managerId = opts.manager.userId;
    await db
      .update(user)
      .set({ name: sampleManager.name, organizationId: orgId, organizationRole: "manager" })
      .where(eq(user.id, managerId));
  } else if (opts.manager === "sample-account") {
    const [row] = await db
      .insert(user)
      .values({ id: crypto.randomUUID(), name: sampleManager.name, email: sampleManager.email, emailVerified: true, organizationId: orgId, organizationRole: "manager" })
      .onConflictDoUpdate({ target: user.email, set: { name: sampleManager.name, organizationId: orgId, organizationRole: "manager" } })
      .returning({ id: user.id });
    managerId = row.id;
  }
  if (managerId) await db.insert(managerTeam).values({ userId: managerId, teamId: opsId }).onConflictDoNothing();

  const shared = await loadSamplePlan(db, orgId, now, { teamId: opsId, shared: true });
  await db.insert(devNote).values({
    planId: shared,
    author: "person",
    text: "I've shared this with Sam so we can use it in our one-to-ones.",
    createdAt: new Date(now.getTime() - 20 * 86_400_000),
  });
  await loadSamplePlan(db, orgId, now, { teamId: opsId, sample: samplePrivatePlan });

  // The manager owns one action in each change plan.
  const plans = await db
    .select({ id: changePlan.id, content: changePlan.content })
    .from(changePlan)
    .innerJoin(change, eq(change.id, changePlan.changeId))
    .where(eq(change.orgId, orgId));
  for (const plan of plans) {
    const n = plan.content.items.findIndex((i) => i.stage === "launch" && !i.stakeholder);
    if (n < 0) continue;
    const items = plan.content.items.map((i, k) => (k === n ? { ...i, owner: sampleManager.name, due: i.due ?? addDays(isoDay(now), 6) } : i));
    await db.update(changePlan).set({ content: { ...plan.content, items } }).where(eq(changePlan.id, plan.id));
  }
  return managerId;
}
