import type { BundledTemplate } from "./types";

export const PUBLISHED_READINESS_KEY = "readiness-published";

const ORIC = "People who work here";

/**
 * A change readiness check made of published, openly licensed questions.
 * Keep the wording exactly as published: evidence for a scale belongs to its
 * exact words. "This change" fills the blank AIM and IAM leave for the name
 * of what is being rated. The answer labels are Talentz's, not the scales' own,
 * so reliability needs a re-check on live data. Theme names, descriptions,
 * targets, suggestions and open questions are Talentz's own.
 *
 * - ORIC: Shea CM, Jacobs SR, Esserman DA, Bruce K, Weiner BJ (2014).
 *   Implementation Science 9:7. doi:10.1186/1748-5908-9-7. CC BY 2.0. The 10
 *   statements kept after factor analysis, in the "People who work here" form.
 * - AIM and IAM: Weiner BJ et al. (2017). Implementation Science 12:108.
 *   doi:10.1186/s13012-017-0635-3. CC BY 4.0.
 *
 * See docs/published-questions.md for the evidence and its limits.
 */
export const readinessPublished: BundledTemplate = {
  key: PUBLISHED_READINESS_KEY,
  name: "Readiness for change, published questions",
  description:
    "18 statements from published research scales: commitment to the change, confidence in making it, whether it is welcome and whether it fits, plus two open questions. Tested mostly with health care and aid workers, and not yet shown to predict whether a change succeeds. Talentz uses its own answer labels, so the published reliability figures may not carry over. Keep the wording as it is: editing a statement means the published evidence no longer applies.",
  kind: "pulse",
  license:
    "Statements from ORIC (Shea et al., 2014, CC BY 2.0) and AIM and IAM (Weiner et al., 2017, CC BY 4.0), with \"this change\" filled in. Everything else CC BY 4.0, Talentz contributors",
  content: {
    competencies: [
      {
        name: "Commitment to the change",
        description: "People here want to make the change and mean to see it through.",
        targetLevel: 4,
        items: [
          { text: `${ORIC} are committed to implementing this change.` },
          { text: `${ORIC} are determined to implement this change.` },
          { text: `${ORIC} are motivated to implement this change.` },
          { text: `${ORIC} will do whatever it takes to implement this change.` },
          { text: `${ORIC} want to implement this change.` },
        ],
        suggestions: [
          "Explain why the change matters now, and ask teams what would make it worth their effort.",
          "Ask a few respected colleagues to say openly why they back the change.",
        ],
      },
      {
        name: "Confidence in making the change",
        description: "People here think they can carry the change out together.",
        targetLevel: 4,
        items: [
          { text: `${ORIC} feel confident that they can manage the politics of implementing this change.` },
          { text: `${ORIC} feel confident that the organization can support people as they adjust to this change.` },
          { text: `${ORIC} feel confident that they can coordinate tasks so that implementation goes smoothly.` },
          { text: `${ORIC} feel confident that they can keep track of progress in implementing this change.` },
          { text: `${ORIC} feel confident that they can handle the challenges that might arise in implementing this change.` },
        ],
        suggestions: [
          "Agree who does what in the first month, and share it with every team involved.",
          "Name the hardest parts of the change and say what help is available for each.",
        ],
      },
      {
        name: "Welcoming the change",
        description: "People find the change acceptable to them.",
        targetLevel: 4,
        items: [
          { text: "This change meets my approval." },
          { text: "This change is appealing to me." },
          { text: "I like this change." },
          { text: "I welcome this change." },
        ],
        suggestions: [
          "Hold listening sessions on what people dislike about the change, and report back on what you can adjust.",
          "Show what the change makes easier in people's own daily work.",
        ],
      },
      {
        name: "Fit of the change",
        description: "People think the change suits the work and the organization.",
        targetLevel: 4,
        items: [
          { text: "This change seems fitting." },
          { text: "This change seems suitable." },
          { text: "This change seems applicable." },
          { text: "This change seems like a good match." },
        ],
        suggestions: [
          "Ask each team where the change doesn't fit how they work, and adapt those parts first.",
          "Try the change with one team and share what had to be adjusted.",
        ],
      },
    ],
    commentQuestions: [
      "What would help you most to make this change work?",
      "What worries you about this change, if anything?",
    ],
  },
};
