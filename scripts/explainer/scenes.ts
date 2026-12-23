/**
 * What the tour shows in each scene, by the ids in src/content/explainer.ts:
 * which app pages, where the camera goes, and what moves. stage.ts draws it.
 *
 * Times are seconds from the start of the scene. An `el` is a CSS selector,
 * optionally followed by "|" and the text the element starts with.
 */

/** Look at an element, showing `width` pixels of the page (1280 is the whole window). */
export type Camera = {
  at: number;
  /** Leave out to look at the whole window. */
  el?: string;
  width?: number;
  /** Move the view up (negative) or down from the element's middle, in page pixels. */
  dy?: number;
  dx?: number;
};

export type Move = {
  /**
   * dial: a score ring fills while its number counts up.
   * draw: a chart part appears from left to right.
   * grow: bars grow from their left edge.
   * rise: things fade in and settle, one after another.
   * ring: a soft outline marks what the voice is talking about.
   * click: press it (a survey answer).
   * people: names move from their box in the last review to their box now.
   */
  do: "dial" | "draw" | "grow" | "rise" | "ring" | "click" | "people";
  el: string;
  at: number;
  /** How long it takes; for a ring, how long it stays. */
  for?: number;
  /** Delay between one element and the next. */
  each?: number;
};

export type PageKey = "new" | "people" | "survey" | "results" | "plan" | "feedback" | "grid" | "fairness" | "succession" | "impact" | "manager";

export type Shot = { page: PageKey; at: number; camera: Camera[]; moves?: Move[] };

/** How the music feels in a scene (see music.py). */
export type Mood = "open" | "steps" | "bright" | "warm" | "lift" | "close";

export type Scene = {
  mood: Mood;
  /** Shortest length in seconds, when the pictures need longer than the voice. */
  atLeast?: number;
  card?: { headline: string; line: string };
  shots?: Shot[];
};

const TREND = '[data-testid="impact-trend"]';
const TREND_LINE = `${TREND} .recharts-line, ${TREND} .recharts-line-dots`;

export const SCENES: Record<string, Scene> = {
  // The payoff first: four quick looks at results.
  hook: {
    mood: "open",
    atLeast: 5.7,
    shots: [
      {
        page: "results",
        at: 0,
        camera: [{ at: 0, el: "main header.bg-ink", width: 1000, dy: 30 }],
        moves: [{ do: "dial", el: "[data-max]", at: 0.1, for: 1.1 }],
      },
      {
        page: "results",
        at: 1.4,
        camera: [{ at: 1.4, el: '[data-testid="gap-chart"]', width: 980 }],
        moves: [{ do: "draw", el: '[data-testid="gap-chart"] .recharts-bar', at: 1.5, for: 1 }],
      },
      {
        page: "grid",
        at: 2.8,
        camera: [{ at: 2.8, el: '[data-testid="box-5"]', width: 960 }],
        moves: [{ do: "people", el: '[data-testid="grid-table"]', at: 2.9, for: 1.1 }],
      },
      {
        page: "impact",
        at: 4.2,
        camera: [{ at: 4.2, el: `${TREND} [data-testid="trend-chart"]`, width: 640, dx: 10 }],
        moves: [{ do: "draw", el: TREND_LINE, at: 4.3, for: 1.1 }],
      },
    ],
  },
  intro: {
    mood: "open",
    card: { headline: "Find out how your team is really doing, then show what changed.", line: "Free and open source" },
  },
  create: {
    mood: "steps",
    shots: [
      {
        page: "new",
        at: 0,
        camera: [{ at: 0 }, { at: 1.9, el: "label|Engagement pulse", width: 900, dy: 40 }],
        moves: [
          { do: "rise", el: "main fieldset label", at: 0.4, for: 0.6, each: 0.12 },
          { do: "ring", el: "label|Engagement pulse", at: 2.6, for: 2 },
        ],
      },
    ],
  },
  reach: {
    mood: "steps",
    shots: [
      {
        page: "people",
        at: 0,
        camera: [
          { at: 0 },
          { at: 1.3, el: "main textarea", width: 1010 },
          { at: 2.7, el: '[data-testid="new-codes"]', width: 1010 },
        ],
        moves: [{ do: "rise", el: '[data-testid="new-codes"] li', at: 2.9, for: 0.4, each: 0.03 }],
      },
      { page: "people", at: 4.5, camera: [{ at: 4.5, el: '[data-testid="channel-preview"]', width: 1010 }] },
    ],
  },
  survey: {
    mood: "steps",
    shots: [
      {
        page: "survey",
        at: 0,
        camera: [{ at: 0 }, { at: 1.4, el: "main fieldset", width: 1000, dy: 190 }],
        moves: [
          { do: "click", el: "main fieldset:has([name]) label|Agree", at: 2.6 },
          { do: "click", el: "main fieldset ~ fieldset label|Strongly agree", at: 3.4 },
          { do: "click", el: "main fieldset ~ fieldset ~ fieldset label|Neither", at: 4.2 },
        ],
      },
    ],
  },
  results: {
    mood: "bright",
    shots: [
      {
        page: "results",
        at: 0,
        camera: [{ at: 0 }, { at: 1.4, el: "main header.bg-ink", width: 1000, dy: 30 }],
        moves: [{ do: "dial", el: "[data-max]", at: 0.6, for: 2 }],
      },
      {
        page: "results",
        at: 3.1,
        camera: [
          { at: 3.1, el: '[data-testid="gap-chart"]', width: 1010 },
          { at: 5.2, el: '[data-testid="theme-list"]', width: 1010, dy: -120 },
        ],
        moves: [
          { do: "draw", el: '[data-testid="gap-chart"] .recharts-bar', at: 3.3, for: 1.1 },
          { do: "rise", el: '[data-testid="theme-list"] > li', at: 5.5, for: 0.5, each: 0.1 },
        ],
      },
    ],
  },
  plan: {
    mood: "bright",
    shots: [
      {
        page: "plan",
        at: 0,
        camera: [{ at: 0 }, { at: 1.7, el: "main ol > li, main fieldset", width: 980, dy: 60 }],
        moves: [{ do: "rise", el: "main ol > li, main fieldset", at: 0.5, for: 0.6, each: 0.25 }],
      },
    ],
  },
  feedback360: {
    mood: "warm",
    shots: [
      {
        page: "feedback",
        at: 0,
        camera: [{ at: 0 }, { at: 1.4, el: "main table", width: 1010 }],
      },
      {
        page: "feedback",
        at: 4.2,
        camera: [{ at: 4.2, el: '[data-testid="feedback-change-bars"]', width: 1010 }],
        moves: [{ do: "grow", el: '[data-testid="feedback-change-bars"] .bg-primary', at: 4.5, for: 1, each: 0.1 }],
      },
    ],
  },
  talent: {
    mood: "warm",
    shots: [
      {
        page: "grid",
        at: 0,
        camera: [{ at: 0 }, { at: 1.6, el: '[data-testid="box-5"]', width: 1010 }],
        moves: [{ do: "people", el: '[data-testid="grid-table"]', at: 3, for: 2.2 }],
      },
    ],
  },
  fairness: {
    mood: "warm",
    shots: [
      {
        page: "fairness",
        at: 0,
        camera: [{ at: 0 }, { at: 1.6, el: "main table", width: 1010, dy: -30 }],
        moves: [
          { do: "rise", el: "main table tbody tr", at: 1.9, for: 0.6, each: 0.3 },
          { do: "ring", el: "main table", at: 3, for: 2.4 },
        ],
      },
    ],
  },
  succession: {
    mood: "warm",
    shots: [
      {
        page: "succession",
        at: 0,
        camera: [{ at: 0 }, { at: 1.5, el: "main table", width: 1000 }],
        moves: [
          { do: "rise", el: "main table tbody tr", at: 1.8, for: 0.5, each: 0.25 },
          { do: "ring", el: "main table tbody tr|Quality lead", at: 3.4, for: 2 },
        ],
      },
    ],
  },
  impact: {
    mood: "lift",
    shots: [
      {
        page: "impact",
        at: 0,
        camera: [{ at: 0 }, { at: 1.4, el: '[data-testid="impact-cards"]', width: 1010, dy: 60 }],
        moves: [{ do: "rise", el: '[data-testid="impact-cards"] > li', at: 0.6, for: 0.6, each: 0.15 }],
      },
      {
        page: "impact",
        at: 3.4,
        camera: [{ at: 3.4, el: TREND, width: 1010 }],
        moves: [{ do: "draw", el: TREND_LINE, at: 3.8, for: 1.8 }],
      },
      { page: "impact", at: 7, camera: [{ at: 7, el: '[data-testid="share-panel"]', width: 1010 }] },
    ],
  },
  manager: {
    mood: "lift",
    shots: [
      {
        page: "manager",
        at: 0,
        camera: [{ at: 0 }, { at: 1.6, el: '[data-testid="manager-surveys"]', width: 1000, dx: 40 }],
        moves: [{ do: "rise", el: '[data-testid="manager-surveys"] > li', at: 0.5, for: 0.5, each: 0.1 }],
      },
    ],
  },
  outro: {
    mood: "close",
    card: { headline: "Free and open source.", line: "Try the demo, or run it yourself: github.com/Kzamd2014/talentz" },
  },
};
