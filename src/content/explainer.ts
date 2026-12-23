/**
 * The home page explainer video: what the voice says in each scene.
 *
 * One source for the narration. `npm run video` reads it to make the
 * synthetic voice, time each scene and write the captions, and the home page
 * shows it as the transcript. Change the words here, then run `npm run video`
 * again (see docs/explainer-video.md).
 */
export type ExplainerScene = {
  /** Matches a scene in scripts/explainer/scenes.ts. */
  id: string;
  /** Short heading for the transcript. */
  title: string;
  /** Short bold words shown at the start of the scene. */
  phrase?: string;
  /** What the voice says. Plain language; it is also the caption text. */
  narration: string;
  /** What is shown on screen, for the transcript (for people who can't see the video). */
  onScreen: string;
};

export const EXPLAINER_SCENES: ExplainerScene[] = [
  {
    id: "hook",
    title: "What you get",
    narration:
      "How is your team really doing? And can you show what got better?",
    onScreen:
      "Four quick looks at results: a score ring filling to 3.36 out of 5, gaps to target, names moving up on a nine-box grid, and a trend line rising.",
  },
  {
    id: "intro",
    title: "Introduction",
    narration:
      "Talentz is a free, open-source change tool for talent practitioners. It helps you answer both.",
    onScreen:
      "A dark purple title card with the Talentz logo: \"Find out how your team is really doing, then show what changed.\"",
  },
  {
    id: "create",
    title: "Start from a template",
    phrase: "Start from a template",
    narration:
      "Start with a ready-made template, or write your own statements.",
    onScreen:
      "The New assessment page with its templates. The view moves in on Engagement pulse.",
  },
  {
    id: "reach",
    title: "Reach everyone",
    phrase: "Reach everyone",
    narration:
      "Invite people by email, print access codes, or send reminders to Slack or Teams.",
    onScreen:
      "The People and links page. The view moves from the box for email addresses, to a set of access codes with a \"Print code cards\" button, to a preview of the messages a Slack or Teams channel would get.",
  },
  {
    id: "survey",
    title: "What people see",
    phrase: "Private by design",
    narration:
      "People answer a short survey. They need no account, and nobody can see which answers are theirs.",
    onScreen:
      "A preview of the survey, with a note that answers are combined with everyone else's. Answers are picked for the first three statements.",
  },
  {
    id: "results",
    title: "See the results",
    phrase: "Find the biggest gaps",
    narration:
      "Once at least five people answer, you see the overall score, the biggest gaps to your targets, and what people are talking about.",
    onScreen:
      "The results report for the sample team pulse. The overall score counts up to 3.36 out of 5. Then the gap chart, where Clarity has the largest gap, and comments grouped into themes.",
  },
  {
    id: "plan",
    title: "Build a plan",
    phrase: "Turn gaps into a plan",
    narration:
      "Talentz drafts an action plan from the largest gaps, ready for you to edit and share.",
    onScreen:
      "The Action plan page. The view moves in on the first priority, Improve clarity, with details, an owner and a date to fill in.",
  },
  {
    id: "feedback360",
    title: "360 feedback",
    phrase: "Help leaders grow",
    narration:
      "For leaders, a 360 sets their own view beside their raters', and a second round shows how they have grown.",
    onScreen:
      "Jordan Lee's 360 report: a table of their own ratings beside all raters', then bars growing to show the change in each competency since round 1.",
  },
  {
    id: "talent",
    title: "Talent reviews",
    phrase: "See who is moving up",
    narration:
      "Talent reviews place people on a nine-box grid of performance and potential, and show who has moved since last time.",
    onScreen:
      "The nine-box grid of the Year-end talent review 2026. Seven names slide from the box they were in at the mid-year review to the box they are in now.",
  },
  {
    id: "fairness",
    title: "Fairness checks",
    phrase: "Check for fairness",
    narration:
      "A fairness check compares groups without naming anyone, so you know which questions to ask.",
    onScreen:
      "The fairness check of last year's talent review. By working pattern, 80% of full-time people were placed as high potential, compared with 20% of part-time people.",
  },
  {
    id: "succession",
    title: "Succession",
    phrase: "Know your bench",
    narration:
      "Succession shows which key roles have someone ready to step in, and which don't.",
    onScreen:
      "The Succession page: three key roles with how many people are ready now or later. Quality lead, with no one ready, is outlined.",
  },
  {
    id: "impact",
    title: "Show your impact",
    phrase: "Show what changed",
    narration:
      "Then run it all again, and the Impact page shows what changed over time. Share the trends with your leaders through a read-only link.",
    onScreen:
      "The Impact page: headline cards, then a line drawing itself from 3.01 to 3.70 over four rounds of the quarterly pulse, then the \"Share with leaders\" form.",
  },
  {
    id: "manager",
    title: "The manager view",
    phrase: "Managers get their own view",
    narration:
      "Managers can sign in too. They see their own team's results, and never who answered.",
    onScreen:
      "The manager's page, with a list of survey results for their team.",
  },
  {
    id: "outro",
    title: "Try it",
    narration:
      "Talentz is free and open source. Try the demo today.",
    onScreen:
      "A dark purple end card: \"Free and open source. Try the demo, or run it yourself: github.com/Kzamd2014/talentz\".",
  },
];

/** Where `npm run video` writes the video, its captions and its poster. */
export const EXPLAINER_FILES = {
  video: "/explainer/talentz-explainer.mp4",
  captions: "/explainer/talentz-explainer.en.vtt",
  poster: "/explainer/talentz-explainer-poster.jpg",
};
