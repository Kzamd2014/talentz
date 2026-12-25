/**
 * Training programs and the surveys that check whether they worked. Every
 * function takes the practitioner's organization id and only touches that
 * organization's rows.
 *
 * Figures come only from getResults, so the floor of 5, the statement floor
 * and the step rule for open surveys all hold before anything is compared.
 * Only everyone's combined figures are used: no groups, no comments, and
 * nothing that ties a person's answers in one survey to another. People are
 * not copied from survey to survey: the notice they see says their email
 * address is used only for the survey it was given for.
 */
import { and, asc, desc, eq, inArray, or, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { assessment, template, trainingProgram, type TemplateContent } from "@/db/schema";
import { addDays } from "@/lib/dev-plans/check-ins";
import { compareStages, type Comparison, type StageResults } from "@/lib/training/compare";
import { contentFor, dueOn, PEOPLE_STAGES, setUpBlock, type Stage, STAGES, surveyName, type TrainingInput } from "@/lib/training/stages";
import { trainingManagersSurvey, trainingProgramSurvey } from "@/templates/training";
import { draftExtras, getAssessmentForBuilder, insertContent } from "./builder";
import { visibleResponses } from "./response-data";
import { getResults } from "./results";

const COLUMN = { before: "beforeId", after: "afterId", later: "laterId", managers: "managersId" } as const satisfies Record<Stage, string>;

export type TrainingSurvey = { id: string; name: string; status: "draft" | "open" | "closed"; responses: number };
export type Training = {
  id: string;
  name: string;
  goal: string | null;
  startsOn: string;
  endsOn: string;
  followUpDays: number;
  surveys: Record<Stage, TrainingSurvey | null>;
};

type Row = typeof trainingProgram.$inferSelect;

async function withSurveys(db: Db, orgId: string, rows: Row[]): Promise<Training[]> {
  const ids = rows.flatMap((r) => STAGES.flatMap((s) => r[COLUMN[s]] ?? []));
  const found = ids.length
    ? await db
        .select({
          id: assessment.id,
          name: assessment.name,
          // Past its close date, a survey takes no more answers.
          status: sql<"draft" | "open" | "closed">`case when ${assessment.status} = 'open' and ${assessment.closeAt} <= now() then 'closed' else ${assessment.status}::text end`,
          responses: visibleResponses,
        })
        .from(assessment)
        .where(and(eq(assessment.orgId, orgId), inArray(assessment.id, ids)))
    : [];
  const byId = new Map(found.map((a) => [a.id, a]));
  return rows.map(({ id, name, goal, startsOn, endsOn, followUpDays, ...r }) => ({
    id,
    name,
    goal,
    startsOn,
    endsOn,
    followUpDays,
    surveys: Object.fromEntries(STAGES.map((s) => [s, byId.get(r[COLUMN[s]] ?? "") ?? null])) as Training["surveys"],
  }));
}

export async function listTraining(db: Db, orgId: string): Promise<Training[]> {
  const rows = await db
    .select()
    .from(trainingProgram)
    .where(eq(trainingProgram.orgId, orgId))
    .orderBy(desc(trainingProgram.startsOn), asc(trainingProgram.name));
  return withSurveys(db, orgId, rows);
}

export async function getTraining(db: Db, orgId: string, id: string): Promise<Training | null> {
  const rows = await db
    .select()
    .from(trainingProgram)
    .where(and(eq(trainingProgram.orgId, orgId), eq(trainingProgram.id, id)));
  return (await withSurveys(db, orgId, rows))[0] ?? null;
}

export async function createTraining(db: Db, orgId: string, input: TrainingInput): Promise<string> {
  const [row] = await db
    .insert(trainingProgram)
    .values({ orgId, ...input })
    .returning({ id: trainingProgram.id });
  return row.id;
}

export async function updateTraining(db: Db, orgId: string, id: string, input: TrainingInput) {
  const updated = await db
    .update(trainingProgram)
    .set(input)
    .where(and(eq(trainingProgram.orgId, orgId), eq(trainingProgram.id, id)))
    .returning({ id: trainingProgram.id });
  return updated.length > 0;
}

/** Delete a program. Its surveys and their results stay. */
export async function deleteTraining(db: Db, orgId: string, id: string) {
  const deleted = await db
    .delete(trainingProgram)
    .where(and(eq(trainingProgram.orgId, orgId), eq(trainingProgram.id, id)))
    .returning({ id: trainingProgram.id });
  return deleted.length > 0;
}

export type SetUpResult = { ok: true; assessmentId: string } | { ok: false; reason: string };

/**
 * Make the draft survey for a stage. The later ones copy the statements of an
 * earlier one word for word, so they can be compared. No people are added.
 */
export async function setUpSurvey(db: Db, orgId: string, id: string, stage: Stage): Promise<SetUpResult> {
  return db.transaction(async (tx) => {
    const own = tx as unknown as Db;
    // Locked, so pressing the button twice can't make two surveys.
    const rows = await tx
      .select()
      .from(trainingProgram)
      .where(and(eq(trainingProgram.orgId, orgId), eq(trainingProgram.id, id)))
      .for("update");
    const [program] = await withSurveys(own, orgId, rows);
    if (!program) return { ok: false, reason: "This program no longer exists." } as const;
    const blocked = setUpBlock(stage, program.surveys);
    if (blocked) return { ok: false, reason: blocked } as const;

    let content: TemplateContent;
    if (stage === "managers") content = trainingManagersSurvey.content;
    else {
      const source = program.surveys.before ?? program.surveys.after;
      content = contentFor(stage, source ? await questionsOf(own, orgId, source.id) : null);
    }
    const [from] = await tx
      .select({ id: template.id })
      .from(template)
      .where(eq(template.key, (stage === "managers" ? trainingManagersSurvey : trainingProgramSurvey).key));
    const [created] = await tx
      .insert(assessment)
      .values({ orgId, templateId: from?.id ?? null, name: surveyName(stage, program.name), status: "draft" })
      .returning({ id: assessment.id });
    await insertContent(tx, created.id, content);
    await tx.update(trainingProgram).set({ [COLUMN[stage]]: created.id }).where(eq(trainingProgram.id, id));
    return { ok: true, assessmentId: created.id } as const;
  });
}

async function questionsOf(db: Db, orgId: string, assessmentId: string): Promise<TemplateContent | null> {
  const a = await getAssessmentForBuilder(db, orgId, assessmentId);
  if (!a) return null;
  return {
    competencies: a.draft.competencies.map((c) => ({
      name: c.name,
      ...(c.description ? { description: c.description } : {}),
      ...(c.targetLevel === null ? {} : { targetLevel: c.targetLevel }),
      items: c.items.map(({ text, allowDontKnow }) => ({ text, allowDontKnow })),
    })),
    ...(a.draft.extraQuestions.length ? { extraQuestions: draftExtras(a.draft) } : {}),
    commentQuestions: a.draft.commentQuestions.map((q) => q.text),
  };
}

export type TrainingImpact = {
  comparison: Comparison;
  /** The stages with results to show, in order. */
  shown: (typeof PEOPLE_STAGES)[number][];
  /** What managers said, one figure per area; null until it can be shown. */
  managers: { name: string; score: number }[] | null;
};

/** The one before-and-after view, from combined figures only. */
export async function getTrainingImpact(db: Db, orgId: string, training: Training): Promise<TrainingImpact> {
  const ready: StageResults[] = [];
  for (const stage of PEOPLE_STAGES) {
    const survey = training.surveys[stage];
    if (!survey || survey.status === "draft") continue;
    const results = await getResults(db, orgId, survey.id);
    if (results.state === "ready") ready.push({ stage, results });
  }
  const m = training.surveys.managers;
  const managers = m && m.status !== "draft" ? await getResults(db, orgId, m.id) : null;
  return {
    comparison: compareStages(ready),
    shown: ready.map((r) => r.stage),
    managers:
      managers?.state === "ready"
        ? managers.scores.competencies.flatMap((c) => (c.mean === null ? [] : [{ name: c.name, score: c.mean }]))
        : null,
  };
}

export type DueSurvey = { trainingId: string; name: string; stage: (typeof PEOPLE_STAGES)[number]; dueOn: string };

/** After this many days nobody is reminded: the moment to ask has passed. */
const STOP_AFTER = 90;

/** Surveys that should be out by now, or within `ahead` days, and aren't yet (not set up, or still a draft). */
export async function listDueSurveys(db: Db, orgId: string, today: string, ahead = 0): Promise<DueSurvey[]> {
  const out: DueSurvey[] = [];
  for (const t of await listTraining(db, orgId)) {
    // One survey at a time: the first one of the three that is due. The managers' one is optional, so it isn't chased.
    const last = PEOPLE_STAGES.filter((s) => t.surveys[s] && t.surveys[s]!.status !== "draft").at(-1);
    const due = PEOPLE_STAGES.slice(last ? PEOPLE_STAGES.indexOf(last) + 1 : 0).filter(
      (s) => dueOn(s, t) <= addDays(today, ahead) && dueOn(s, t) >= addDays(today, -STOP_AFTER),
    );
    // The latest whose day has come (an earlier one's moment has passed), or else the first one coming up.
    const next = due.filter((s) => dueOn(s, t) <= today).at(-1) ?? due[0];
    if (next) out.push({ trainingId: t.id, name: t.name, stage: next, dueOn: dueOn(next, t) });
  }
  return out;
}

/** For a program's managers' survey: the surveys the people who took part got. Empty for any other survey. */
export async function participantSurveys(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select()
    .from(trainingProgram)
    .where(and(eq(trainingProgram.orgId, orgId), eq(trainingProgram.managersId, assessmentId)));
  const ids = row ? PEOPLE_STAGES.flatMap((s) => row[COLUMN[s]] ?? []) : [];
  if (ids.length === 0) return [];
  return db
    .select({ id: assessment.id, invitesDeletedAt: assessment.invitesDeletedAt })
    .from(assessment)
    .where(and(eq(assessment.orgId, orgId), inArray(assessment.id, ids)));
}

/** The program a survey belongs to, for a link back to it. */
export async function getSurveyTraining(db: Db, orgId: string, assessmentId: string) {
  const [row] = await db
    .select({ id: trainingProgram.id, name: trainingProgram.name })
    .from(trainingProgram)
    .where(and(eq(trainingProgram.orgId, orgId), or(...STAGES.map((s) => eq(trainingProgram[COLUMN[s]], assessmentId)))));
  return row ?? null;
}
