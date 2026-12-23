/**
 * Plain words on what results can and can't tell you, shown where someone
 * picks a template or acts on a result. Drafted with Kelly (Dec 22, 2026).
 * Where the questions come from is in docs/published-questions.md.
 */
export const QUESTIONS_URL = "https://github.com/Kzamd2014/talentz/blob/main/docs/published-questions.md";

export const TEMPLATE_LIMITS =
  "These are starter templates. Unless a template says its questions are published, the statements were written for Talentz and haven't been tested for reliability or validity. Edit them to fit your team.";

const TARGETS = "The targets are starting points you can change, not benchmarks from other organizations.";

export const RESULTS_LIMITS = `Use these results to start a conversation, not as a measurement on their own. The statements haven't been validated. ${TARGETS}`;

/** For a survey that still has the published statements word for word. */
export const PUBLISHED_RESULTS_LIMITS = `Use these results to start a conversation, not as a measurement on their own. The statements come from published research, tested mostly with health care and aid workers. Talentz uses different answer labels, so their published reliability may not carry over, and they haven't been shown to predict outcomes. ${TARGETS} Sources: ORIC (Shea et al., 2014), AIM and IAM (Weiner et al., 2017).`;

export const resultsLimits = (published: boolean) => (published ? PUBLISHED_RESULTS_LIMITS : RESULTS_LIMITS);

export const READINESS_LIMITS =
  "\u201cReady\u201d, \u201cGetting there\u201d and \u201cNot ready yet\u201d are Talentz's own cut-offs. They don't predict whether a change will succeed.";

export const FEEDBACK_LIMITS =
  "This is feedback for development. Ratings reflect the people who gave them as well as the person rated. Don't use them alone to decide pay, promotion or dismissal.";

export const PLACEMENT_LIMITS =
  "A placement is a judgment made at one meeting, not a test result. Don't use it as the only basis for a decision about someone.";
