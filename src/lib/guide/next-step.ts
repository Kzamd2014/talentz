/**
 * The one thing a practitioner should do next on an assessment, worked out
 * from its state. Shown at the top of the assessment's Overview so the steps
 * (questions, people, open, send, results, plan) never have to be guessed.
 */

export type NextStepInput = {
  /** draft, open or closed; an open assessment past its close date counts as closed. */
  status: "draft" | "open" | "closed";
  invited: number;
  sent: number;
  responses: number;
  /** The anonymity floor: results show from this many responses. */
  floor: number;
  /** Whether the assessment has a Readiness view. */
  readiness: boolean;
  /** Stays open as people come and go: `responses` counts only those already in the results. */
  ongoing?: boolean;
  /** A draft that opens by itself: the day, written out. */
  opensOn?: string;
};

export type NextStep = {
  title: string;
  text: string;
  /** Where the main action happens: a tab of this assessment, or "status" for the Status panel on Overview. */
  action?: { label: string; tab: "questions" | "people" | "results" | "readiness" | "plan" | "status" | "preview" };
  /** A quieter second option. */
  secondary?: { label: string; tab: "questions" | "people" | "results" | "readiness" | "plan" | "status" | "preview" };
};

const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

function ongoingStep(s: NextStepInput, unsent: number, unlocked: boolean, report: NonNullable<NextStep["action"]>): NextStep {
  if (s.status === "draft") {
    return {
      title: "Check the questions, then open it",
      text: "This survey stays open, so you don't need everyone's address now. Open it when the questions are final, then add each person when their time comes.",
      action: { label: "Go to Open for answers", tab: "status" },
      secondary: { label: "Preview the survey", tab: "preview" },
    };
  }
  if (s.status === "closed") {
    return unlocked
      ? {
          title: "Agree an action plan and share the report",
          text: "The results are frozen. Turn the biggest gaps into a short action plan, then run the survey again so the next year can be compared with this one.",
          action: { label: "Open the action plan", tab: "plan" },
          secondary: report,
        }
      : {
          title: "Not enough answers for results",
          text: `Fewer than ${s.floor} people answered before it closed, so nothing can be shown. Run it again, and leave it open for longer or include more people.`,
        };
  }
  if (unsent > 0) {
    return {
      title: `Send links to ${people(unsent)}`,
      text: "Email each person their private link.",
      action: { label: "Send links", tab: "people" },
    };
  }
  if (!unlocked) {
    return {
      title: "Add people as they come and go",
      text: `Results show once at least ${s.floor} people have answered and the calendar quarter is over. Until then, keep adding each person when their time comes.`,
      action: { label: "Add people", tab: "people" },
    };
  }
  return {
    title: "Read the results so far",
    text: `The results include ${people(s.responses)}. They change only when a new batch of ${s.floor} or more answers is added.`,
    action: report,
    secondary: { label: "Add people", tab: "people" },
  };
}

export function nextStep(s: NextStepInput): NextStep {
  const unsent = s.invited - s.sent;
  const unlocked = s.responses >= s.floor;
  const report = s.readiness
    ? { label: "See the readiness view", tab: "readiness" as const }
    : { label: "See the results", tab: "results" as const };

  if (s.ongoing && (s.status !== "draft" || s.invited === 0)) return ongoingStep(s, unsent, unlocked, report);

  if (s.status === "draft" && s.opensOn) {
    return s.invited === 0
      ? {
          title: "Add the people you want to ask",
          text: `This round is due to open by itself on ${s.opensOn}, but only if there are people on its list. If that day has passed, it opens the day after you add them.`,
          action: { label: "Add people", tab: "people" },
          secondary: { label: "Preview the survey", tab: "preview" },
        }
      : {
          title: `Check the list before ${s.opensOn}`,
          text: `This round opens by itself that day and emails a link to ${people(s.invited)}. Take off anyone who has left and add anyone new.`,
          action: { label: "Check the list", tab: "people" },
          secondary: { label: "Preview the survey", tab: "preview" },
        };
  }

  if (s.status === "draft") {
    if (s.invited === 0) {
      return {
        title: "Add the people you want to ask",
        text: "Check the questions and targets, preview the survey, then add people by pasting their email addresses or uploading a file. Nobody gets anything until you open the assessment and send links.",
        action: { label: "Add people", tab: "people" },
        secondary: { label: "Preview the survey", tab: "preview" },
      };
    }
    return {
      title: "Open it for answers",
      text: `${people(s.invited)} ${s.invited === 1 ? "is" : "are"} on the list. When the questions are final, open the assessment, then send the links. Once it is open, the questions can't change.`,
      action: { label: "Go to Open for answers", tab: "status" },
      secondary: { label: "Preview the survey", tab: "preview" },
    };
  }

  if (s.status === "open") {
    if (unsent > 0) {
      return {
        title: `Send links to ${people(unsent)}`,
        text: "Email each person their private link.",
        action: { label: "Send links", tab: "people" },
      };
    }
    if (s.invited === 0 && s.responses === 0) {
      return {
        title: "Add the people you want to ask",
        text: "The assessment is open, but nobody has a link yet.",
        action: { label: "Add people", tab: "people" },
      };
    }
    if (!unlocked) {
      const left = s.floor - s.responses;
      return {
        title: `Waiting for answers: ${s.responses} of ${s.floor} needed`,
        text: `Results show once ${s.floor} people have answered, so nobody's answers can be picked out. ${left} more ${left === 1 ? "is" : "are"} needed. A reminder goes only to people who haven't answered.`,
        action: s.sent > s.responses ? { label: "Send a reminder", tab: "people" } : undefined,
      };
    }
    return {
      title: "Read the results",
      text: `${people(s.responses)} have answered, so the results are ready. They keep updating until you close the assessment, which freezes them for your report.`,
      action: report,
      secondary: { label: "Close it when you're done", tab: "status" },
    };
  }

  if (!unlocked) {
    return {
      title: "Not enough answers for results",
      text: `Only ${s.responses} of the ${s.floor} answers needed came in. Reopen the assessment and send a reminder to collect more.`,
      action: { label: "Go to Reopen", tab: "status" },
    };
  }
  return {
    title: "Agree an action plan and share the report",
    text: "The results are frozen. Turn the biggest gaps into a short action plan, then save the report as a PDF for your leaders. Run it again later to show what changed.",
    action: { label: "Open the action plan", tab: "plan" },
    secondary: report,
  };
}
