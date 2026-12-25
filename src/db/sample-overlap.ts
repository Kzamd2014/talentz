/**
 * Two more sample changes for the change load page. They overlap each other,
 * and the scheduling change while it runs, for Operations, and the first one
 * has messages and training planned and both checks filled in. Dates follow the
 * day they are loaded, so the demo always shows an overlap.
 */
import { addSuggestedComms } from "../lib/data/change-comms";
import { saveCheck } from "../lib/data/change-checks";
import { createImpact } from "../lib/data/change-impacts";
import { createChange } from "../lib/data/changes";
import { createStakeholder } from "../lib/data/stakeholders";
import { addDays, isoDay } from "../lib/dev-plans/check-ins";
import type { CheckAnswers, CheckKind } from "../lib/checks/questions";
import type { Db } from "./index";

const sampleChecks: Record<CheckKind, CheckAnswers> = {
  sponsor: { present: 1, decides: 0, example: 2, leaders: 0, managers: 1, doubts: 0, time: 0, budget: 0, priority: 2 },
  risk: { reach: 1, depth: 1, pace: 0, past: 1, trust: "unsure", others: 1, busy: 2 },
};

/** Stakeholders by role only. */
export const sampleOverlap = [
  {
    name: "Online expenses (sample)",
    description: "Expense claims move from paper forms to an app.",
    planned: true,
    startsIn: -30,
    goesLiveIn: 40,
    stakeholders: [
      { name: "Finance manager", group: "Finance", influence: 4, support: 5 },
      { name: "Depot managers", group: "Operations", influence: 3, support: 3 },
    ],
    impacts: [
      {
        group: "Finance",
        people: 12,
        sizes: { tasks: 3, tools: 3, skills: 2, role: 1 },
        before: "Checks and types in about 300 paper claims a month.",
        after: "Reviews only the claims the app flags, and answers questions about the new rules.",
      },
      {
        group: "Operations",
        people: 85,
        sizes: { tasks: 1, tools: 2 },
        before: "Keeps paper receipts and posts a form each month.",
        after: "Takes a photo of each receipt on a phone.",
      },
    ],
  },
  {
    name: "New team structure (sample)",
    description: "Two regional teams join into one.",
    planned: false,
    startsIn: -10,
    goesLiveIn: 55,
    stakeholders: [
      { name: "Regional leads", group: "Operations", influence: 4, support: 3 },
      { name: "Account managers", group: "Sales", influence: 3, support: 3 },
    ],
    // Sales has nothing recorded, so the demo shows what a missing size looks like.
    impacts: [
      {
        group: "Operations",
        people: 85,
        sizes: { team: 3, role: 2, place: 1 },
        before: "Two regional teams, each with its own manager and meetings.",
        after: "One team, with a new manager for about half the people.",
      },
    ],
  },
];

export async function loadSampleOverlap(db: Db, orgId: string, now = new Date()) {
  const today = isoDay(now);
  for (const { name, description, startsIn, goesLiveIn, stakeholders, impacts, planned } of sampleOverlap) {
    const changeId = await createChange(db, orgId, { name, description, startDate: addDays(today, startsIn), goLiveDate: addDays(today, goesLiveIn) });
    for (const s of stakeholders) {
      if (!(await createStakeholder(db, orgId, changeId, { ...s, notes: null, action: null, actionOwner: null })))
        throw new Error("Could not add a sample stakeholder.");
    }
    for (const i of impacts)
      if ((await createImpact(db, orgId, changeId, i)) !== "saved") throw new Error("Could not add a sample affected group.");
    if (planned && (await addSuggestedComms(db, orgId, changeId, now)).result !== "saved") throw new Error("Could not add the sample messages.");
    if (planned)
      for (const kind of ["sponsor", "risk"] as const)
        if (!(await saveCheck(db, orgId, changeId, kind, sampleChecks[kind], today))) throw new Error("Could not add a sample check.");
  }
}
