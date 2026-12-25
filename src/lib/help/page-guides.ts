/**
 * Which guide "Help with this page" opens. The first match wins, so put a page
 * before the section it is in. "*" stands for one part of the address, and a
 * pattern also covers every page below it. A page with no match gets a link to
 * all the guides.
 */
export const PAGE_GUIDES: [pattern: string, slug: string][] = [
  ["/dashboard/assessments/new", "create-a-survey"],
  ["/dashboard/assessments/*/questions", "create-a-survey"],
  ["/dashboard/assessments/*/preview", "create-a-survey"],
  ["/dashboard/assessments/*/languages", "languages"],
  ["/dashboard/assessments/*/people", "invite-people"],
  ["/dashboard/assessments/*/results", "read-results"],
  ["/dashboard/assessments/*/readiness", "readiness"],
  ["/dashboard/assessments/*/plan", "action-plan"],
  ["/dashboard/assessments", "getting-started"],
  ["/dashboard/actions", "action-plan"],
  ["/dashboard/changes", "change-projects"],
  ["/dashboard/settings/sign-in", "company-sign-in"],
  ["/dashboard/settings/activity", "activity-log"],
  ["/dashboard/roles", "roles-and-paths"],
  ["/manager", "manager-view"],
  ["/s", "answer-a-survey"],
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
