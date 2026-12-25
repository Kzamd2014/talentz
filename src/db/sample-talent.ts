/**
 * Release 4 sample data: 360s with a rerun for the leadership program cohort,
 * the cohort itself, two talent review rounds (the second open, with a
 * calibration log and a manager's proposal), a succession plan, role profiles and talent pools. Loaded
 * after loadSampleTeams, by the seed script and the demo site.
 *
 * Rater answers go straight into the tables as submitted surveys leave them,
 * with no link to the invites (as in loadSampleAssessment).
 */
import { and, asc, eq } from "drizzle-orm";
import { changeAssessmentStatus } from "../lib/data/assessments";
import { moveInCalibration } from "../lib/data/calibration";
import { createCohort } from "../lib/data/cohorts";
import { addRaters, list360Templates, start360 } from "../lib/data/feedback";
import { newCodes } from "../lib/data/pseudonyms";
import { createRerun } from "../lib/data/reruns";
import { addExampleRoles } from "../lib/data/role-profiles";
import { addSuccessor, createRole } from "../lib/data/succession";
import { addMember, createPool } from "../lib/data/talent-pools";
import { closeReview, createReview, proposePlacement, savePlacement } from "../lib/data/talent-reviews";
import type { Db } from "./index";
import { seededRandom } from "./sample-org";
import {
  sample360Comments,
  sample360Lift,
  sample360Raters,
  sample360Scores,
  sample360Self,
  sampleCohortName,
  sampleCohortPeople,
  samplePools,
  sampleReviews,
  sampleRoles,
  sampleTalentPeople,
} from "./sample-data";
import { answer, assessment, competency, invite, item, person, response, selfRating, talentPlacement, team } from "./schema";

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const slug = (name: string) => name.toLowerCase().replace(/[^a-z]+/g, ".");

export async function loadSampleTalent(db: Db, orgId: string, opts: { managerId?: string | null; now?: Date } = {}) {
  const now = opts.now ?? new Date();

  // People: the sample plans' people are already there; add the rest.
  const teams = new Map((await db.select({ id: team.id, name: team.name }).from(team).where(eq(team.orgId, orgId))).map((t) => [t.name, t.id]));
  const codes = await newCodes(db, orgId, "person", sampleTalentPeople.length);
  await db.insert(person).values(
    sampleTalentPeople.map((p, n) => ({ orgId, code: codes[n], name: p.name, email: p.email, jobTitle: p.jobTitle, teamId: teams.get(p.team) ?? null })),
  );
  const people = new Map((await db.select({ id: person.id, name: person.name }).from(person).where(eq(person.orgId, orgId))).map((p) => [p.name, p.id]));
  const id = (name: string) => {
    const found = people.get(name);
    if (!found) throw new Error(`Sample person missing: ${name}`);
    return found;
  };

  // 360s: a first round six months ago and a rerun now, for everyone in the cohort.
  const set = (await list360Templates(db, orgId)).find((t) => !t.own && t.name === "Leadership 360");
  if (!set) throw new Error("The Leadership 360 template is not loaded.");
  // Each person's are separate, so they load at the same time, with their own random numbers.
  const add360s = async (name: string, n: number) => {
    const random = seededRandom(360 + n);
    const started = await start360(db, orgId, { personId: id(name), templateId: set.id });
    if (!started.ok) throw new Error("Could not start a sample 360.");
    const raters = sample360Raters.map((group, k) => ({ email: `rater${k + 1}.for.${slug(name)}@example.com`, group, line: k + 1 }));
    await addRaters(db, orgId, started.id, raters);
    const first = new Date(now.getTime() - 180 * DAY);
    await run360(db, orgId, started.id, { lift: 0, personal: (n % 3) * 0.1, withSelf: n === 0, random, on: first });
    await db.update(assessment).set({ createdAt: new Date(first.getTime() - 14 * DAY) }).where(eq(assessment.id, started.id));

    const rerun = await createRerun(db, orgId, started.id);
    if (!rerun.ok) throw new Error("Could not rerun a sample 360.");
    await run360(db, orgId, rerun.id, { lift: sample360Lift, personal: (n % 3) * 0.1, withSelf: n === 0, random, on: now });
    // Listed in the same order every time.
    await db.update(assessment).set({ createdAt: new Date(now.getTime() - n * 1000) }).where(eq(assessment.id, rerun.id));
  };
  await createCohort(db, orgId, { name: sampleCohortName, personIds: sampleCohortPeople.map(id) });

  // Talent reviews: mid-year (closed) and year-end (open, being calibrated).
  const addReviews = async () => {
    const teamIds = [...teams.values()];
    const { first, second, placements, notes, moves, proposal, movedBy } = sampleReviews;
    const mid = await createReview(db, orgId, { name: first.name, reviewOn: isoDay(new Date(now.getTime() - first.daysAgo * DAY)), teamIds, fromReviewId: null });
    if (!mid.ok) throw new Error("Could not create the sample review.");
    for (const [name, [[performance, potential]]] of Object.entries(placements)) {
      await savePlacement(db, orgId, mid.id, id(name), { performance, potential, note: "" });
    }
    await closeReview(db, orgId, mid.id, new Date(now.getTime() - (first.daysAgo - 7) * DAY));
    const yearEnd = await createReview(db, orgId, { name: second.name, reviewOn: isoDay(new Date(now.getTime() - second.daysAgo * DAY)), teamIds, fromReviewId: mid.id });
    if (!yearEnd.ok) throw new Error("Could not create the sample review.");
    for (const [name, [, [performance, potential]]] of Object.entries(placements)) {
      await savePlacement(db, orgId, yearEnd.id, id(name), { performance, potential, note: notes[name] ?? "" });
    }
    for (const m of moves) {
      await moveInCalibration(db, orgId, { userId: null, email: movedBy }, yearEnd.id, id(m.person), { performance: m.to[0], potential: m.to[1], reason: m.reason });
    }
    // The sample manager's proposal. With no manager account (the practitioner
    // demo) it is stored with no proposer, so calibration still shows it.
    const [performance, potential] = proposal.placement;
    if (opts.managerId) {
      await proposePlacement(db, orgId, opts.managerId, yearEnd.id, id(proposal.person), { performance, potential, note: proposal.note });
    } else {
      await db
        .update(talentPlacement)
        .set({ proposedPerformance: performance, proposedPotential: potential, proposedNote: proposal.note, proposedBy: null, proposedAt: now })
        .where(and(eq(talentPlacement.reviewId, yearEnd.id), eq(talentPlacement.personId, id(proposal.person))));
    }
    return { midYearReviewId: mid.id, yearEndReviewId: yearEnd.id };
  };

  // Succession.
  const addSuccession = async () => {
    for (const r of sampleRoles) {
      const role = await createRole(db, orgId, { title: r.title, teamId: teams.get(r.team) ?? null, holderPersonId: id(r.holder) });
      if (!role.ok) throw new Error("Could not create a sample key role.");
      for (const s of r.successors) await addSuccessor(db, orgId, role.id, id(s.person), { readiness: s.readiness, note: s.note });
    }
  };

  // Role profiles and career paths, matching the sample people's job titles.
  if ((await addExampleRoles(db, orgId)) !== "ok") throw new Error("Could not add the sample roles.");

  // Talent pools.
  const addPools = async () => {
    for (const p of samplePools) {
      const pool = await createPool(db, orgId, { name: p.name, purpose: p.purpose, readyAim: p.readyAim });
      if (!pool.ok) throw new Error("Could not create a sample talent pool.");
      for (const m of p.people) {
        const added = await addMember(db, orgId, pool.id, id(m.person), { readiness: m.readiness, note: m.note });
        if (added !== "ok") throw new Error("Could not add someone to a sample talent pool.");
      }
    }
  };

  // None of these needs the others.
  const [reviews] = await Promise.all([addReviews(), addSuccession(), addPools(), ...sampleCohortPeople.map(add360s)]);
  return reviews;
}

/** Open a 360, add every rater's answers (and the person's own ratings), mark the invites used, and close it. */
async function run360(
  db: Db,
  orgId: string,
  assessmentId: string,
  o: { lift: number; personal: number; withSelf: boolean; random: () => number; on: Date },
) {
  await changeAssessmentStatus(db, orgId, assessmentId, "open");
  await db.update(invite).set({ sentAt: o.on, used: true }).where(eq(invite.assessmentId, assessmentId));
  const ratingItems = await db
    .select({ id: item.id, name: competency.name })
    .from(item)
    .innerJoin(competency, eq(competency.id, item.competencyId))
    .where(and(eq(item.assessmentId, assessmentId), eq(item.type, "rating")))
    .orderBy(asc(item.position));
  const commentItems = await db
    .select({ id: item.id })
    .from(item)
    .where(and(eq(item.assessmentId, assessmentId), eq(item.type, "comment")))
    .orderBy(asc(item.position));
  const rows = await db
    .insert(response)
    .values(sample360Raters.map((group) => ({ assessmentId, groupTag: group, submittedOn: isoDay(o.on) })))
    .returning({ id: response.id });
  await db.insert(answer).values(
    rows.flatMap((r, k) => [
      ...ratingItems.map((i) => {
        const bias = (sample360Scores[i.name] ?? 3) + o.lift + o.personal;
        return { responseId: r.id, itemId: i.id, rating: Math.min(5, Math.max(1, Math.round(bias + (o.random() - 0.5) * 2))), dontKnow: false };
      }),
      ...commentItems.map((i, q) => ({ responseId: r.id, itemId: i.id, comment: sample360Comments[q][k % sample360Comments[q].length] })),
    ]),
  );
  if (o.withSelf) {
    await db.insert(selfRating).values(ratingItems.map((i) => ({ assessmentId, itemId: i.id, rating: sample360Self[i.name] ?? 3, dontKnow: false })));
  }
  await changeAssessmentStatus(db, orgId, assessmentId, "close");
}

