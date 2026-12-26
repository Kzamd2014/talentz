/**
 * Where to start on a new change project, which otherwise opens on eight pages
 * with no order. Shown until the change has a readiness check and a saved
 * plan. Who is affected is suggested only at the very start, so it never nags
 * someone who chose to begin elsewhere.
 */
export type ChangeStepInput = { groups: number; assessments: number; planSaved: boolean };

export type ChangeStep = {
  title: string;
  text: string;
  /** A page of the change, or "assessment" for a new assessment in it. */
  action: { label: string; to: "affected" | "plan" | "assessment" };
  secondary?: { label: string; to: "affected" | "plan" | "assessment" };
};

export function nextChangeStep(s: ChangeStepInput): ChangeStep | null {
  if (!s.assessments && !s.planSaved && !s.groups) {
    return {
      title: "Start with who is affected",
      text: "Record which groups the change touches and how much. It takes a few minutes, shows who needs the most help, and shapes the messages and training Talentz suggests.",
      action: { label: "Record the groups", to: "affected" },
      secondary: { label: "Ask people first", to: "assessment" },
    };
  }
  if (!s.assessments) {
    return {
      title: "Ask people how ready they are",
      text: "Send a short readiness survey before the change starts. Run it again later, and the timeline shows whether readiness moved.",
      action: { label: "Create a readiness survey", to: "assessment" },
    };
  }
  if (!s.planSaved) {
    return {
      title: "Draft the change plan",
      text: "Talentz suggests actions from what you have recorded so far, and from readiness results once 5 people have answered. Edit them, then save.",
      action: { label: "Draft the plan", to: "plan" },
    };
  }
  return null;
}
