/**
 * A sample training program with its three surveys and the managers' one, all
 * closed, so the before-and-after view has something to show. Dates follow
 * the day it is loaded. Loaded after loadSampleRelease5 by the seed script
 * and the demo site.
 */
import { createTraining, setUpSurvey } from "../lib/data/training";
import { addDays, isoDay } from "../lib/dev-plans/check-ins";
import type { Stage } from "../lib/training/stages";
import type { Db } from "./index";
import { seededRandom } from "./sample-org";
import { runRound } from "./sample-release5";

export const sampleTraining = {
  name: "First-time managers (sample)",
  goal: "Hold a one-to-one with each person every month, and give feedback within a week.",
  startsIn: -110,
  endsIn: -80,
  people: 14,
  managers: 6,
};

type Round = { stage: Stage; closedDaysAgo: number; answers: number; scores: Record<string, number>; comments: string[][] };

const rounds: Round[] = [
  {
    stage: "before",
    closedDaysAgo: 108,
    answers: sampleTraining.people,
    scores: { "Knowing how": 2.6, Confidence: 2.5, "Using it at work": 2.3, "Support to use it": 3.1 },
    comments: [
      ["Give feedback without it feeling awkward.", "Run one-to-ones that are worth the time.", "Hand work over instead of doing it myself."],
      ["Finding the time during busy weeks.", "My own manager may not work this way.", "Falling back into old habits."],
    ],
  },
  {
    stage: "after",
    closedDaysAgo: 75,
    answers: 13,
    scores: { "Knowing how": 4.2, Confidence: 3.8, "Support to use it": 3.2, "The program itself": 4.3 },
    comments: [
      ["Book a one-to-one with everyone this month.", "Use the feedback steps on Friday.", "Agree what good looks like before I hand work over."],
      ["More practice, fewer slides.", "Leave more time for our own examples.", "Nothing, it worked well."],
    ],
  },
  {
    stage: "later",
    closedDaysAgo: 14,
    answers: 11,
    scores: { "Knowing how": 4.0, Confidence: 3.9, "Using it at work": 3.4, "Support to use it": 2.9 },
    comments: [
      ["I hold one-to-ones every month now.", "I give feedback sooner.", "I plan the week with the team."],
      ["Too many meetings already.", "No time to practice in busy weeks.", "I would like a refresher."],
    ],
  },
  {
    stage: "managers",
    closedDaysAgo: 12,
    answers: sampleTraining.managers,
    scores: { "What managers see": 3.7, "Backing from managers": 3.0 },
    comments: [["A short guide to what was covered.", "Time set aside for one-to-ones.", "A follow-up session in the spring."]],
  },
];

export async function loadSampleTraining(db: Db, orgId: string, now = new Date()): Promise<string> {
  const random = seededRandom(11);
  const today = isoDay(now);
  const { name, goal, startsIn, endsIn } = sampleTraining;
  const id = await createTraining(db, orgId, { name, goal, startsOn: addDays(today, startsIn), endsOn: addDays(today, endsIn), followUpDays: 60 });
  for (const r of rounds) {
    const made = await setUpSurvey(db, orgId, id, r.stage);
    if (!made.ok) throw new Error(`Could not set up a sample training survey: ${made.reason}`);
    await runRound(db, orgId, made.assessmentId, {
      closedOn: new Date(now.getTime() - r.closedDaysAgo * 86_400_000),
      groups: Array.from({ length: r.answers }, () => null),
      scores: r.scores,
      comments: r.comments,
      random,
    });
  }
  return id;
}
