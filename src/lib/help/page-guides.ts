/**
 * Which guide "Help with this page" opens. The first match wins, so put a page
 * before the section it is in. "*" stands for one part of the address, and a
 * pattern also covers every page below it. A page with no match gets a link to
 * all the guides.
 */
export const PAGE_GUIDES: [pattern: string, slug: string][] = [
  ["/dashboard/ask", "ask-a-question"],
  ["/dashboard/impact", "impact"],
  ["/dashboard/assessments/new", "create-a-survey"],
  ["/dashboard/assessments/*/questions", "create-a-survey"],
  ["/dashboard/assessments/*/preview", "create-a-survey"],
  ["/dashboard/assessments/*/template", "templates"],
  ["/dashboard/assessments/*/languages", "languages"],
  ["/dashboard/assessments/*/people", "invite-people"],
  ["/dashboard/assessments/*/results", "read-results"],
  ["/dashboard/assessments/*/readiness", "readiness"],
  ["/dashboard/assessments/*/plan", "action-plan"],
  ["/dashboard/assessments", "getting-started"],
  ["/dashboard/actions", "action-plan"],
  ["/dashboard/changes/*/comms", "messages-and-training"],
  ["/dashboard/changes/load", "change-load"],
  ["/dashboard/changes/*/affected", "who-is-affected"],
  ["/dashboard/changes/*/checks", "sponsor-and-risk"],
  ["/dashboard/changes/*/stakeholders", "stakeholder-map"],
  ["/dashboard/changes/*/adoption", "track-adoption"],
  ["/dashboard/changes/*/plan", "change-plan"],
  ["/dashboard/changes/*/rehearsal", "rehearse-an-announcement"],
  ["/dashboard/changes/*/report", "change-report"],
  ["/dashboard/changes", "change-projects"],
  ["/dashboard/settings/sign-in", "company-sign-in"],
  ["/dashboard/settings/activity", "activity-log"],
  ["/dashboard/feedback/cohorts", "360-cohorts"],
  ["/dashboard/feedback/fairness", "fairness-check"],
  ["/dashboard/feedback", "run-a-360"],
  ["/dashboard/reviews/*/grid", "nine-box"],
  ["/dashboard/reviews/*/fairness", "fairness-check"],
  ["/dashboard/reviews", "talent-reviews"],
  ["/dashboard/succession/what-if", "succession-what-ifs"],
  ["/dashboard/succession/pools", "talent-pools"],
  ["/dashboard/succession", "succession"],
  ["/dashboard/people", "people-and-teams"],
  ["/dashboard/plans", "development-plans"],
  ["/dashboard/templates", "templates"],
  ["/dashboard/settings/connections", "staff-directory"],
  ["/dashboard/settings", "privacy-settings"],
  ["/manager/reviews", "manager-tasks"],
  ["/manager/plans", "manager-tasks"],
  ["/manager/feedback", "manager-tasks"],
  ["/dashboard/training", "training-impact"],
  ["/dashboard/roles", "roles-and-paths"],
  ["/manager", "manager-view"],
  ["/s", "answer-a-survey"],
  ["/code", "answer-with-a-code"],
  ["/f", "your-360"],
  ["/p", "your-development-plan"],
];

export function guideForPath(path: string): string | null {
  const parts = path.split("/").filter(Boolean);
  if (parts.length === 1 && parts[0] === "dashboard") return "getting-started";
  const match = PAGE_GUIDES.find(([pattern]) =>
    pattern
      .split("/")
      .filter(Boolean)
      .every((p, i) => (p === "*" ? parts[i] !== undefined : p === parts[i])),
  );
  return match?.[1] ?? null;
}
