/**
 * A larger sample survey for the demo and the seed: 48 answers to the Employee
 * survey, closed two weeks ago, so the results can show which areas move with
 * engagement. People's answers are made up: each has a general mood, and some
 * areas follow it more closely than others.
 */
import { and, asc, eq } from "drizzle-orm";
import { RECOMMEND_QUESTION } from "../lib/builder/draft";
import { createAssessment } from "../lib/data/builder";
import { getResults } from "../lib/data/results";
import type { Db } from "./index";
import { seededRandom } from "./sample-org";
import { answer, assessment, competency, item, response, template } from "./schema";

export const sampleSurveyName = "Employee survey (sample)";
const GROUPS = ["Operations", "Sales", "Finance", "Customer care"];
const PEOPLE = 48;
const DAY = 86_400_000;

/** Typical score, and how closely the area follows a person's mood (0 to 1). */
const AREAS: Record<string, [number, number]> = {
  Engagement: [3.5, 0.95],
  Direction: [3.4, 0.4],
  "Everyday support": [3.7, 0.15],
  "Manager conversations": [4.1, 0.35],
  Growth: [3.0, 0.9],
  Appreciation: [3.1, 0.7],
  Workload: [2.8, 0.05],
  Belonging: [4.1, 0.3],
};
const COMMENTS = [
  ["Clearer steps for moving up.", "Fewer last-minute changes to the plan.", "More time to learn new skills.", "Say thank you more often.", "Fix the slow booking system.", "More people on the late shift."],
  ["The way the team helps each other.", "My manager's open door.", "Flexible start times.", "Friday catch-ups."],
];

const CHOICE = {
  text: "Which one of these would help you most right now?",
  options: ["Clearer priorities", "More time to learn", "Better tools", "More people on the team", "More flexible hours"],
  /** How many picked each. The rest preferred not to say. Flexible hours stays under 5, so the report shows how that is hidden. */
  picked: [14, 11, 9, 6, 3],
};

export async function loadSampleSurvey(db: Db, orgId: string, now = new Date()): Promise<string> {
  const [survey] = await db.select({ id: template.id }).from(template).where(eq(template.key, "employee-survey"));
  const id = survey && (await createAssessment(db, orgId, survey.id, sampleSurveyName));
  if (!id) throw new Error("Could not create the sample employee survey.");
  const closeAt = new Date(now.getTime() - 14 * DAY);
  await db.update(assessment).set({ status: "open", closeAt, createdAt: new Date(closeAt.getTime() - 14 * DAY) }).where(eq(assessment.id, id));

  const [recommend, choice] = await db
    .insert(item)
    .values([
      { assessmentId: id, type: "recommend", text: RECOMMEND_QUESTION, position: 1000 },
      { assessmentId: id, type: "choice", text: CHOICE.text, options: CHOICE.options, position: 1001 },
    ])
    .returning({ id: item.id });
  const picks = CHOICE.picked.flatMap((n, option) => Array<number>(n).fill(option));
  // Its own numbers, so the scores stay as they were before these questions.
  const lean = seededRandom(31);

  const statements = await db
    .select({ id: item.id, area: competency.name })
    .from(item)
    .innerJoin(competency, eq(competency.id, item.competencyId))
    .where(and(eq(item.assessmentId, id), eq(item.type, "rating")))
    .orderBy(asc(item.position));
  const questions = await db.select({ id: item.id }).from(item).where(and(eq(item.assessmentId, id), eq(item.type, "comment"))).orderBy(asc(item.position));

  const random = seededRandom(30);
  const spread = () => (random() + random() - 1) * 1.7;
  const submittedOn = closeAt.toISOString().slice(0, 10);
  const people = await db
    .insert(response)
    .values(Array.from({ length: PEOPLE }, (_, n) => ({ assessmentId: id, groupTag: GROUPS[n % GROUPS.length], submittedOn })))
    .returning({ id: response.id });
  await db.insert(answer).values(
    people.flatMap(({ id: responseId }, n) => {
      const mood = spread();
      const own = new Map(Object.keys(AREAS).map((area) => [area, spread()]));
      return [
        ...statements.map((s) => {
          const [typical, follows] = AREAS[s.area];
          const lean = follows * mood + (1 - follows) * own.get(s.area)!;
          const dontKnow = random() < 0.03;
          return { responseId, itemId: s.id, dontKnow, rating: dontKnow ? null : Math.min(5, Math.max(1, Math.round(typical + lean + (random() - 0.5) * 0.9))) };
        }),
        { responseId, itemId: recommend.id, choice: Math.min(10, Math.max(0, Math.round(7.4 + mood * 2.2 + (lean() - 0.5) * 2))) },
        // Spread over everyone, so a choice doesn't follow the groups (7 and 48 share no factor).
        picks[(n * 7) % PEOPLE] === undefined
          ? { responseId, itemId: choice.id, dontKnow: true }
          : { responseId, itemId: choice.id, choice: picks[(n * 7) % PEOPLE] },
        // About one person in four leaves a comment.
        ...questions.filter((_, q) => (n + q) % 4 === 0).map((c, q) => ({ responseId, itemId: c.id, comment: COMMENTS[q][Math.floor(n / 4) % COMMENTS[q].length] })),
      ];
    }),
  );
  // Frozen at its close date by the first read, as a real one is.
  await getResults(db, orgId, id);
  await db.update(assessment).set({ status: "closed" }).where(eq(assessment.id, id));
  return id;
}
