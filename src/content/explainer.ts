/**
 * The home page explainer video: what the voice says in each scene.
 *
 * One source for the narration. `npm run video` reads it to make the
 * synthetic voice, time each scene and write the captions, and the home page
 * shows it as the transcript. Change the words here, then run `npm run video`
 * again (see docs/explainer-video.md).
 */
export type ExplainerScene = {
  /** Matches a scene in scripts/explainer/record.ts. */
  id: string;
  /** Short heading for the transcript. */
  title: string;
  /** What the voice says. Plain language; it is also the caption text. */
  narration: string;
  /** What is shown on screen, for the transcript (for people who can't see the video). */
  onScreen: string;
};

export const EXPLAINER_SCENES: ExplainerScene[] = [
  {
    id: "intro",
    title: "Introduction",
    narration:
      "Talentz is a free, open-source change tool for talent practitioners. Here is how it works.",
    onScreen:
      "A dark green title card with the Talentz logo: \"Find out how your team is really doing, then show what changed.\"",
  },
  {
    id: "demo",
    title: "Start the demo",
    narration:
      "On the demo site, choose Try it as a talent practitioner. You get your own sample organization, and no email is needed.",
    onScreen:
      "The Talentz home page. The pointer clicks \"Try it as a talent practitioner\" and the demo home page opens.",
  },
  {
    id: "dashboard",
    title: "Your home page",
    narration: "Your home page lists your assessments and change projects, with a few places to start.",
    onScreen:
      "A \"Start here\" box with three suggested first steps, above a list of sample assessments and change projects.",
  },
  {
    id: "create",
    title: "Create an assessment",
    narration:
      "To set up an assessment, pick a template, such as the engagement pulse. Give it a name and create a draft. You can change any statement or target before you send it.",
    onScreen:
      "The New assessment page. The pointer picks the Engagement pulse template, types the name \"Spring team pulse\" and selects Create draft. The draft's statements and targets appear.",
  },
  {
    id: "invite",
    title: "Invite people",
    narration:
      "Next, add your team. Paste their email addresses, with an optional group for each person. Everyone gets their own private link, and nobody needs an account.",
    onScreen:
      "The People and links tab. Three email addresses, each with a group (Sales or Operations), are pasted in and added. The invited list shows them as \"Not sent yet\".",
  },
  {
    id: "reach",
    title: "Reach everyone",
    narration:
      "For people without email, print access codes and hand them out. And if your team uses Slack or Teams, reminders can go there too.",
    onScreen:
      "Further down the same page, the pointer selects Add codes and a set of new access codes appears with a \"Print code cards\" button. Then, under Team channel, \"Preview the messages\" shows the exact words a Slack or Teams channel would get.",
  },
  {
    id: "survey",
    title: "What people see",
    narration:
      "This is what people see: a short survey in plain language. Answers are combined, and nobody can see which answers are theirs.",
    onScreen:
      "A preview of the survey. Each statement has five choices, from Strongly disagree to Strongly agree, plus Don't know. The pointer picks an answer for the first three statements.",
  },
  {
    id: "results",
    title: "See the results",
    narration:
      "Once at least five people answer, the results open. You see scores against your targets, the biggest gaps, and comments grouped into themes. With fewer than five answers, results stay hidden to protect people.",
    onScreen:
      "The results report for the sample team pulse: a dark cover with an overall score of 3.36 out of 5, a gap chart of each theme's score against its target, and comment themes such as \"Clarity and priorities\".",
  },
  {
    id: "plan",
    title: "Build a plan",
    narration:
      "The action plan starts from the largest gaps. Edit it, then save the report as a PDF to share with your leaders.",
    onScreen:
      "The Action plan tab lists five priorities, each with details, an owner and a date. Then the report's \"Save as PDF\" button.",
  },
  {
    id: "rerun",
    title: "Run it again",
    narration:
      "Later, run it again with the same questions. Talentz shows how the scores moved between rounds, so you can show what changed.",
    onScreen:
      "The assessment overview with \"Start round 2\". Then a readiness report for a change project, with a table of how each area moved from the baseline round to the mid-point round.",
  },
  {
    id: "feedback360",
    title: "360 feedback",
    narration:
      "For leaders, run a 360. Raters answer privately, and each group shows only with five or more answers. The report sets the person's own view beside their raters', and a second round shows how they have grown.",
    onScreen:
      "The 360 feedback page lists the sample leadership program. The pointer opens Jordan Lee's report: strengths, biggest gaps, where their own view differs, scores by competency against a target, and a chart of change since round 1.",
  },
  {
    id: "talent",
    title: "Talent reviews",
    narration:
      "Talent reviews place people on a nine-box grid of performance and potential. Calibrate the placements together, with a reason logged for every move, then see who moved since the last review and a suggested next step for each person.",
    onScreen:
      "The Talent reviews page. The pointer opens the Year-end talent review 2026 and then its 9-box grid, with names in boxes such as \"Ready for more\" and \"Growing fast\", followed by a count of who moved up since the mid-year review.",
  },
  {
    id: "fairness",
    title: "Fairness checks",
    narration:
      "Once a review closes, a fairness check compares groups, such as full time and part time. There is one for 360s too. Small groups are combined and nobody is named. A gap is a reason to ask questions, not proof of bias.",
    onScreen:
      "The closed Year-end talent review 2025 and its fairness check. By working pattern, 80% of full-time people were placed as high potential, compared with 20% of part-time people. Then the pointer rests on the Fairness check button on the 360 feedback page.",
  },
  {
    id: "succession",
    title: "Succession",
    narration:
      "Succession lists your key roles, who could step in, and how ready they are, so you can see where the bench is thin.",
    onScreen:
      "The Succession page: a summary saying two of three key roles have no one ready now, and a table of roles with their holder and bench strength. The pointer opens Operations manager, showing two successors and how ready each is.",
  },
  {
    id: "impact",
    title: "Show your impact",
    narration:
      "The Impact page shows what changed over time, across your surveys, change projects, talent reviews and succession. Choose a period or a team, then make a read-only link to share the trends with your leaders.",
    onScreen:
      "The Impact page: headline cards, a \"What moved\" list in plain sentences, and a chart of the quarterly pulse rising from 3.01 to 3.70 over four rounds. Then the \"Share with leaders\" form, where the pointer types \"Leadership team\" and rests on Make link.",
  },
  {
    id: "manager",
    title: "The manager view",
    narration:
      "Managers can sign in too. They see their own team's results, development plans and talent reviews, and never who answered.",
    onScreen:
      "The home page again. The pointer clicks \"Try it as a manager\" and the manager's page opens, listing team results, shared development plans and changes affecting the team.",
  },
  {
    id: "outro",
    title: "Try it",
    narration: "Talentz is free and open source. Try the demo, or run it on your own server.",
    onScreen:
      "A dark green end card: \"Free and open source. Try the demo, or run it yourself: github.com/Kzamd2014/talentz\".",
  },
];

/** Where `npm run video` writes the video, its captions and its poster. */
export const EXPLAINER_FILES = {
  video: "/explainer/talentz-explainer.mp4",
  captions: "/explainer/talentz-explainer.en.vtt",
  poster: "/explainer/talentz-explainer-poster.jpg",
};
