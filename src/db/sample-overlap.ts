/**
 * Two more sample changes for the change load page. They overlap each other,
 * and the scheduling change while it runs, for Operations. Dates follow the
 * day they are loaded, so the demo always shows an overlap.
 */
import { createChange } from "../lib/data/changes";
import { createStakeholder } from "../lib/data/stakeholders";
import { addDays, isoDay } from "../lib/dev-plans/check-ins";
import type { Db } from "./index";

/** Stakeholders by role only. */
export const sampleOverlap = [
  {
    name: "Online expenses (sample)",
    description: "Expense claims move from paper forms to an app.",
    startsIn: -30,
    goesLiveIn: 40,
    stakeholders: [
      { name: "Finance manager", group: "Finance", influence: 4, support: 5 },
      { name: "Depot managers", group: "Operations", influence: 3, support: 3 },
    ],
  },
  {
    name: "New team structure (sample)",
    description: "Two regional teams join into one.",
    startsIn: -10,
    goesLiveIn: 55,
    stakeholders: [
      { name: "Regional leads", group: "Operations", influence: 4, support: 3 },
      { name: "Account managers", group: "Sales", influence: 3, support: 3 },
    ],
  },
];

export async function loadSampleOverlap(db: Db, orgId: string, now = new Date()) {
  const today = isoDay(now);
  for (const { name, description, startsIn, goesLiveIn, stakeholders } of sampleOverlap) {
    const changeId = await createChange(db, orgId, { name, description, startDate: addDays(today, startsIn), goLiveDate: addDays(today, goesLiveIn) });
    for (const s of stakeholders) {
      if (!(await createStakeholder(db, orgId, changeId, { ...s, notes: null, action: null, actionOwner: null })))
        throw new Error("Could not add a sample stakeholder.");
    }
  }
}
