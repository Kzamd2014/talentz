/**
 * Release 5 sample data, loaded after loadSampleTalent by the seed script and
 * the demo site:
 * - a year of impact: a quarterly pulse run four times, a second change with
 *   two closed readiness rounds and an adoption measure, the first change's
 *   baseline frozen, and monthly bench strength snapshots;
 * - a used sheet of access codes on the sample pulse (counts only);
 * - a "Working pattern" fairness field and last year's closed talent review,
 *   with a gap worth a look in the fairness check.
 *
 * Responses go straight into the tables as submitted surveys leave them, with
 * no link to invites or codes. Rounds are frozen through getResults at their
 * close date (an open survey whose close date has passed), as a real one is.
 */
import { and, asc, desc, eq, inArray, isNull } from "drizzle-orm";
import { addCodes } from "../lib/data/access-codes";
import { createAssessment } from "../lib/data/builder";
import { attachAssessment, createChange } from "../lib/data/changes";
import { createMeasure, recordValues } from "../lib/data/adoption";
import { addFairnessField, setPersonFairness } from "../lib/data/fairness-fields";
import { saveBenchSnapshot } from "../lib/data/impact";
import { createRerun } from "../lib/data/reruns";
import { getResults } from "../lib/data/results";
import { closeReview, createReview, savePlacement } from "../lib/data/talent-reviews";
import type { Db } from "./index";
import { addSampleResponses, seededRandom } from "./sample-org";
import {
  sampleAssessmentName,
  sampleCodes,
  sampleComments,
  sampleEarlierReview,
  sampleFairnessField,
  sampleQuarterlyPulse,
  sampleReadinessComments,
  sampleReadinessGroups,
  sampleReadinessRounds,
  sampleReadinessTemplateKey,
  sampleSecondChange,
  sampleTemplateKey,
  typicalScores,
} from "./sample-data";
import { assessment, benchSnapshot, invite, person, team, template } from "./schema";

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);
const monthLabel = (d: Date) => d.toLocaleDateString("en", { month: "long", year: "numeric", timeZone: "UTC" });
const lifted = (scores: Record<string, number>, lift: number) =>
  Object.fromEntries(Object.entries(scores).map(([k, v]) => [k, Math.min(4.8, Math.max(1.2, v + lift))]));

/** Fill an assessment with responses, close it on `closedOn` and freeze its results there. */
export async function runRound(
  db: Db,
  orgId: string,
  assessmentId: string,
  opts: { closedOn: Date; groups: (string | null)[]; scores: Record<string, number>; comments: string[][]; random: () => number; label?: string },
) {
  const createdAt = new Date(opts.closedOn.getTime() - 21 * DAY);
  // Open with a close date that has passed: the first read freezes the results at that date.
  await db
    .update(assessment)
    .set({ status: "open", closeAt: opts.closedOn, createdAt, ...(opts.label ? { roundLabel: opts.label } : {}) })
    .where(eq(assessment.id, assessmentId));
  await addSampleResponses(db, assessmentId, opts.groups, opts.scores, opts.comments, opts.random);
  const results = await getResults(db, orgId, assessmentId);
  if (results.state !== "ready") throw new Error("A sample round didn't pass the floor.");
  await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, assessmentId));
}

/**
 * The year of impact: the quarterly pulse and the second change. Needs nothing
 * but the organization, so the demo loads it while the rest is loading.
 */
export async function loadSampleYear(db: Db, orgId: string, opts: { now?: Date } = {}): Promise<{ changeId: string }> {
  const now = opts.now ?? new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  const [pulse] = await db.select().from(template).where(eq(template.key, sampleTemplateKey));
  const [readiness] = await db.select().from(template).where(eq(template.key, sampleReadinessTemplateKey));

  // A quarterly pulse over the year: one rerun chain.
  const addPulses = async () => {
    const random = seededRandom(5);
    let previous: string | null = null;
    for (const round of sampleQuarterlyPulse.rounds) {
      let id: string;
      if (previous) {
        const rerun = await createRerun(db, orgId, previous);
        if (!rerun.ok) throw new Error("Could not rerun the sample pulse.");
        id = rerun.id;
      } else {
        const made = await createAssessment(db, orgId, pulse.id, sampleQuarterlyPulse.name);
        if (!made) throw new Error("Could not create the sample pulse.");
        id = made;
      }
      const closedOn = ago(round.daysAgo);
      await runRound(db, orgId, id, {
        closedOn,
        label: monthLabel(closedOn),
        groups: sampleQuarterlyPulse.groups,
        scores: lifted(typicalScores, round.lift),
        comments: sampleComments,
        random,
      });
      previous = id;
    }
  };

  // A second change: readiness before and after, and desk bookings.
  const addSecondChange = async () => {
    const random = seededRandom(6);
    const second = sampleSecondChange;
    const changeId = await createChange(db, orgId, second.change);
    const base = lifted(sampleReadinessRounds[0].scores, 0.3);
    for (const round of second.rounds) {
      const id = await createAssessment(db, orgId, readiness.id, `Hybrid working readiness: ${round.label.toLowerCase()} (sample)`);
      if (!id || !(await attachAssessment(db, orgId, changeId, id, round.label))) throw new Error("Could not add a sample readiness round.");
      await runRound(db, orgId, id, {
        closedOn: ago(round.daysAgo),
        groups: sampleReadinessGroups,
        scores: lifted(base, round.lift),
        comments: sampleReadinessComments,
        random,
      });
    }
    const measureId = await createMeasure(db, orgId, changeId, second.measure);
    if (!measureId) throw new Error("Could not add the sample measure.");
    await recordValues(
      db,
      orgId,
      changeId,
      measureId,
      second.values.map((value, n) => ({ recordedOn: isoDay(ago((second.values.length - n) * 30)), value })),
    );
    return changeId;
  };

  const [changeId] = await Promise.all([addSecondChange(), addPulses()]);
  return { changeId };
}

/** The rest, loaded after loadSampleTalent and loadSampleYear. */
export async function loadSampleRelease5(db: Db, orgId: string, opts: { now?: Date } = {}) {
  const now = opts.now ?? new Date();
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  // The first change's closed baseline, frozen at the end of its round.
  const [baseline] = await db
    .select({ id: assessment.id })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.name, sampleReadinessRounds[0].name)));
  if (baseline) {
    const closedOn = new Date(new Date(`${sampleReadinessRounds[0].createdOn}T17:00:00Z`).getTime() + 14 * DAY);
    await db.update(assessment).set({ status: "open", closeAt: closedOn }).where(eq(assessment.id, baseline.id));
    await getResults(db, orgId, baseline.id);
    await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, baseline.id));
  }

  // Printed access codes on the sample pulse, some used. Only counts ever show.
  const [teamPulse] = await db
    .select({ id: assessment.id })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), eq(assessment.name, sampleAssessmentName)));
  if (teamPulse) {
    const made = await addCodes(db, orgId, teamPulse.id, sampleCodes.made, sampleCodes.group);
    if (!made.ok) throw new Error("Could not add sample codes.");
    const codes = await db
      .select({ id: invite.id })
      .from(invite)
      .where(and(eq(invite.assessmentId, teamPulse.id), eq(invite.kind, "code")))
      .orderBy(asc(invite.id))
      .limit(sampleCodes.used);
    await db.update(invite).set({ used: true }).where(inArray(invite.id, codes.map((c) => c.id)));
    await addSampleResponses(db, teamPulse.id, Array<string>(sampleCodes.used).fill(sampleCodes.group), typicalScores, sampleComments, seededRandom(7));
    // Nobody has seen the open figures stored while the sample was set up, so start them afresh with these answers in.
    await db.update(assessment).set({ frozenResults: null }).where(and(eq(assessment.id, teamPulse.id), isNull(assessment.resultsFrozenAt)));
  }

  // A fairness field, and last year's closed talent review.
  const people = new Map((await db.select({ id: person.id, name: person.name }).from(person).where(eq(person.orgId, orgId))).map((p) => [p.name, p.id]));
  const field = await addFairnessField(db, orgId, { name: sampleFairnessField.name, choices: sampleFairnessField.choices });
  if (field.ok) {
    for (const [name, value] of Object.entries(sampleFairnessField.values)) {
      const id = people.get(name);
      if (id) await setPersonFairness(db, orgId, id, { [field.id]: value });
    }
  }
  const teamIds = (await db.select({ id: team.id }).from(team).where(eq(team.orgId, orgId))).map((t) => t.id);
  const earlier = await createReview(db, orgId, {
    name: sampleEarlierReview.name,
    reviewOn: isoDay(ago(sampleEarlierReview.daysAgo)),
    teamIds,
    fromReviewId: null,
  });
  if (!earlier.ok) throw new Error("Could not create the earlier sample review.");
  for (const [name, [performance, potential]] of Object.entries(sampleEarlierReview.placements)) {
    const id = people.get(name);
    if (id) await savePlacement(db, orgId, earlier.id, id, { performance, potential, note: "" });
  }
  await closeReview(db, orgId, earlier.id, ago(sampleEarlierReview.daysAgo - 7));

  // Bench strength a month at a time over the year, building up to today's.
  await db.delete(benchSnapshot).where(eq(benchSnapshot.orgId, orgId));
  await saveBenchSnapshot(db, orgId, now);
  const [today] = await db.select().from(benchSnapshot).where(eq(benchSnapshot.orgId, orgId)).orderBy(desc(benchSnapshot.takenAt)).limit(1);
  if (today && today.roles > 0) {
    const months = 11;
    await db.insert(benchSnapshot).values(
      Array.from({ length: months }, (_, n) => {
        const share = n / months;
        const readyNow = Math.floor(today.readyNow * share);
        return {
          orgId,
          takenAt: ago((months - n) * 30),
          roles: today.roles,
          readyNow,
          noSuccessor: Math.min(today.roles - readyNow, Math.max(today.noSuccessor, Math.ceil((today.roles - readyNow) * (1 - share)))),
        };
      }),
    );
  }
}
